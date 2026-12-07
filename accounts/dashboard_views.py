import secrets

from django.db import IntegrityError

from django.views.decorators.http import require_POST

from django.contrib.auth.password_validation import validate_password

from django.http import JsonResponse

import json

from PIL import Image

import random

import re

from datetime import timedelta

from decimal import Decimal, InvalidOperation, ROUND_HALF_UP

from uuid import uuid4

from django.shortcuts import (
    render,
    redirect,
    get_object_or_404,
)

from django.contrib.auth import (
    authenticate,
    login,
)

from .decorators import admin_required, distributor_required

from django.contrib.auth.models import User

from django.contrib import messages

from django.views.decorators.csrf import ensure_csrf_cookie

from django.views.decorators.cache import never_cache

from django.utils import timezone

from django.db import transaction

from django.db.models.deletion import ProtectedError

from django.db.models import Q

from django.core.mail import send_mail

from django.core.validators import validate_email

from django.core.exceptions import ValidationError

from django.core.paginator import Paginator

from .models import (
    OTPVerification,
    DistributorProfile,
    Customer,
    Product,
    Invoice,
    InvoiceItem,
    Payment,
)


def _get_dashboard_metrics(invoices, customers, products):
    from django.db.models import Sum, Count
    from django.utils import timezone

    today = timezone.localdate()

    financial_invoices = invoices.exclude(
        status__in=["DRAFT", "CANCELLED"]
    )

    total_sales = financial_invoices.aggregate(
        total=Sum("grand_total")
    )["total"] or Decimal("0.00")

    received_amount = Payment.objects.filter(
        invoice__in=financial_invoices
    ).aggregate(
        total=Sum("amount")
    )["total"] or Decimal("0.00")

    pending_amount = max(
        total_sales - received_amount,
        Decimal("0.00")
    )

    monthly_sales = financial_invoices.filter(
        invoice_date__year=today.year,
        invoice_date__month=today.month,
    ).aggregate(
        total=Sum("grand_total")
    )["total"] or Decimal("0.00")

    today_sales = financial_invoices.filter(
        invoice_date=today
    ).aggregate(
        total=Sum("grand_total")
    )["total"] or Decimal("0.00")

    active_invoice_count = financial_invoices.count()

    average_invoice_value = (
        total_sales / active_invoice_count
        if active_invoice_count
        else Decimal("0.00")
    )

    return {
        "total_customers": customers.count(),
        "total_products": products.count(),
        "total_invoices": invoices.count(),
        "active_invoice_count": active_invoice_count,
        "total_sales": total_sales,
        "received_amount": received_amount,
        "pending_amount": pending_amount,
        "monthly_sales": monthly_sales,
        "today_sales": today_sales,
        "average_invoice_value": average_invoice_value,
        "low_stock_products": products.filter(stock__lte=5).count(),
        "paid_invoices": invoices.filter(status="PAID").count(),
        "partial_invoices": invoices.filter(status="PARTIAL").count(),
        "unpaid_invoices": invoices.filter(status="UNPAID").count(),
        "draft_invoices": invoices.filter(status="DRAFT").count(),
        "recent_invoices": invoices.select_related(
            "customer"
        ).order_by("-invoice_date", "-created_at")[:8],
    }


@admin_required
def dashboard(request):
    invoices = Invoice.objects.all()
    customers = Customer.objects.all()
    products = Product.objects.all()

    context = _get_dashboard_metrics(
        invoices,
        customers,
        products,
    )

    return render(
        request,
        "accounts/admin_dashboard.html",
        context,
    )


@distributor_required
def distributor_dashboard(request):
    profile = get_object_or_404(
        DistributorProfile,
        user=request.user,
        user__is_superuser=False,
    )

    invoices = Invoice.objects.filter(distributor=profile)
    customers = Customer.objects.filter(distributor=profile)
    products = Product.objects.filter(distributor=profile)

    context = _get_dashboard_metrics(
        invoices,
        customers,
        products,
    )

    fields = [
        bool(profile.business_name.strip()),
        bool(profile.phone.strip()),
        bool(profile.business_address.strip()),
        bool(profile.gstin.strip()),
        bool(profile.logo),
    ]

    total_fields = len(fields)
    completed_fields = sum(fields)
    progress_percentage = round(
        completed_fields * 100 / total_fields
    )

    context.update({
        "profile": profile,
        "total_fields": total_fields,
        "completed_fields": completed_fields,
        "progress_percentage": progress_percentage,
    })

    return render(
        request,
        "accounts/dashboard.html",
        context,
    )


@admin_required
def admin_reports(request):
    """Admin-only business reports with date filtering and CSV export."""
    import csv
    from datetime import date
    from decimal import Decimal
    from django.db.models import Sum, Count
    from django.http import HttpResponse


    invoices = Invoice.objects.select_related("customer").all().order_by("-invoice_date")

    date_filter_submitted = "start_date" in request.GET or "end_date" in request.GET

    start_date = request.GET.get("start_date", "").strip()
    end_date = request.GET.get("end_date", "").strip()
    parsed_start = None
    parsed_end = None
    date_error = ""

    if date_filter_submitted:
        if not start_date or not end_date:
            date_error = "Both start date and end date are required."
        else:
            try:
                parsed_start = date.fromisoformat(start_date)
                parsed_end = date.fromisoformat(end_date)

                if parsed_start > parsed_end:
                    date_error = "Start date cannot be later than end date."

            except ValueError:
                date_error = "Please enter valid dates."

    if not date_error:
        if parsed_start:
            invoices = invoices.filter(invoice_date__gte=parsed_start)
        if parsed_end:
            invoices = invoices.filter(invoice_date__lte=parsed_end)
    if request.GET.get("export") == "csv" and not date_error:
        response = HttpResponse(content_type="text/csv")
        response["Content-Disposition"] = 'attachment; filename="billing_reports.csv"'
        writer = csv.writer(response)
        writer.writerow([
            "Invoice Number", "Customer", "Date",
            "Status", "Subtotal", "GST", "Grand Total"
        ])
        for invoice in invoices:
            writer.writerow([
                invoice.invoice_number,
                invoice.customer.name,
                invoice.invoice_date,
                invoice.status,
                invoice.subtotal,
                invoice.gst_amount,
                invoice.grand_total,
            ])
        return response

    active_invoices = invoices.exclude(status__in=["DRAFT", "CANCELLED"])

    total_sales = active_invoices.aggregate(
        total=Sum("grand_total")
    )["total"] or Decimal("0.00")

    paid_amount = Payment.objects.filter(
        invoice__in=active_invoices
    ).aggregate(
        total=Sum("amount")
    )["total"] or Decimal("0.00")

    pending_amount = total_sales - paid_amount

    gst_total = active_invoices.aggregate(
        total=Sum("gst_amount")
    )["total"] or Decimal("0.00")

    draft_amount = invoices.filter(status="DRAFT").aggregate(
        total=Sum("grand_total")
    )["total"] or Decimal("0.00")

    status_counts = {
        "PAID": invoices.filter(status="PAID").count(),
        "UNPAID": invoices.filter(status="UNPAID").count(),
        "PARTIAL": invoices.filter(status="PARTIAL").count(),
        "DRAFT": invoices.filter(status="DRAFT").count(),
        "CANCELLED": invoices.filter(status="CANCELLED").count(),
    }

    daily_sales = active_invoices.values("invoice_date").annotate(
        total=Sum("grand_total"),
        invoice_count=Count("id")
    ).order_by("-invoice_date")[:15]

    context = {
        "start_date": start_date,
        "end_date": end_date,
        "date_error": date_error,
        "total_invoices": invoices.count(),
        "total_sales": total_sales,
        "paid_amount": paid_amount,
        "pending_amount": pending_amount,
        "gst_total": gst_total,
        "draft_amount": draft_amount,
        "status_counts": status_counts,
        "total_customers": Customer.objects.count(),
        "total_products": Product.objects.count(),
        "low_stock_products": Product.objects.filter(stock__lte=5).count(),
        "daily_sales": daily_sales,
        "recent_invoices": invoices[:10],
    }

    if request.GET.get("export") == "pdf" and not date_error:
        from io import BytesIO
        from django.template.loader import render_to_string
        from xhtml2pdf import pisa

        pdf_html = render_to_string(
            "accounts/reports_pdf.html",
            {**context, "generated_on": timezone.localdate()},
        )
        pdf_buffer = BytesIO()
        pdf_result = pisa.CreatePDF(pdf_html, dest=pdf_buffer)

        if pdf_result.err:
            return HttpResponse("PDF generation failed.", status=500)

        response = HttpResponse(pdf_buffer.getvalue(), content_type="application/pdf")
        response["Content-Disposition"] = 'attachment; filename="billing_reports.pdf"'
        return response

    return render(request, "accounts/reports.html", context)


@distributor_required
def qr_scanner(request):
    import re
    from decimal import Decimal
    from urllib.parse import urlsplit

    import cv2
    import numpy as np

    from django.db.models import Sum
    from django.http import JsonResponse
    from .models import Invoice

    context = {}

    def get_invoice_details(qr_value):
        parsed_url = urlsplit(qr_value.strip())
        match = re.fullmatch(r"/invoices/(\d+)/?", parsed_url.path)

        if not match:
            return None, "This QR code does not contain a valid invoice URL."

        try:
            invoice = Invoice.objects.select_related("customer").get(
                pk=int(match.group(1)),
                distributor=request.user.distributor_profile
            )
        except (Invoice.DoesNotExist, ValueError):
            return None, "Invoice not found."

        paid_amount = invoice.payments.aggregate(
            total=Sum("amount")
        )["total"] or Decimal("0.00")

        balance = invoice.grand_total - paid_amount

        details = {
            "invoice_id": invoice.id,
            "invoice_number": invoice.invoice_number,
            "invoice_date": invoice.invoice_date.strftime("%d-%m-%Y"),
            "customer_name": invoice.customer.name,
            "subtotal": f"{invoice.subtotal:.2f}",
            "gst_amount": f"{invoice.gst_amount:.2f}",
            "grand_total": f"{invoice.grand_total:.2f}",
            "paid_amount": f"{paid_amount:.2f}",
            "balance": f"{balance:.2f}",
            "status": invoice.status,
        }

        return details, None

    if request.method == "POST":
        uploaded_file = request.FILES.get("qr_image")
        submitted_qr_data = request.POST.get("qr_data", "").strip()

        if submitted_qr_data:
            invoice_info, error = get_invoice_details(submitted_qr_data)

            if invoice_info:
                return JsonResponse({
                    "success": True,
                    "qr_data": submitted_qr_data,
                    "invoice": invoice_info,
                })

            return JsonResponse({
                "success": False,
                "error": error,
            }, status=400)

        if not uploaded_file:
            context["error"] = "Please upload a QR code image."
        elif uploaded_file.size > 5 * 1024 * 1024:
            context["error"] = "QR image must be 5 MB or smaller."
        else:
            try:
                image_bytes = uploaded_file.read()
                image_array = np.frombuffer(image_bytes, dtype=np.uint8)
                image = cv2.imdecode(image_array, cv2.IMREAD_COLOR)

                if image is None:
                    context["error"] = "Invalid image file."
                else:
                    detector = cv2.QRCodeDetector()
                    data, points, _ = detector.detectAndDecode(image)

                    if data:
                        context["qr_data"] = data
                        invoice_info, error = get_invoice_details(data)

                        if invoice_info:
                            context["invoice_info"] = invoice_info
                        else:
                            context["error"] = error
                    else:
                        context["error"] = (
                            "No QR code detected. Please try another image."
                        )

            except Exception:
                context["error"] = "Unable to scan this image."

    return render(request, "accounts/qr_scanner.html", context)



# ============================================================
# NEW DASHBOARD JSON API FOR THE FRONTEND
# ============================================================

def dashboard_data_api(request):
    from django.db.models import Sum, Count
    from datetime import timedelta

    if not request.user.is_authenticated or not request.user.is_active:
        return JsonResponse({
            "ok": False,
            "message": "Login required."
        }, status=401)

    if request.user.is_superuser:
        invoices = Invoice.objects.all()
        customers = Customer.objects.all()
        products = Product.objects.all()
        role = "admin"
    else:
        profile = DistributorProfile.objects.filter(
            user=request.user,
            user__is_superuser=False
        ).first()

        if not profile:
            return JsonResponse({
                "ok": False,
                "message": "Distributor access required."
            }, status=403)

        invoices = Invoice.objects.filter(distributor=profile)
        customers = Customer.objects.filter(distributor=profile)
        products = Product.objects.filter(distributor=profile)
        role = "distributor"

    today = timezone.localdate()
    month_start = today.replace(day=1)

    financial = invoices.exclude(
        status__in=["DRAFT", "CANCELLED"]
    )

    total_sales = financial.aggregate(
        total=Sum("grand_total")
    )["total"] or Decimal("0.00")

    received = Payment.objects.filter(
        invoice__in=financial
    ).aggregate(
        total=Sum("amount")
    )["total"] or Decimal("0.00")

    pending = max(total_sales - received, Decimal("0.00"))

    month_invoices = financial.filter(
        invoice_date__year=today.year,
        invoice_date__month=today.month
    )

    month_sales = month_invoices.aggregate(
        total=Sum("grand_total")
    )["total"] or Decimal("0.00")

    month_received = Payment.objects.filter(
        invoice__in=month_invoices
    ).aggregate(
        total=Sum("amount")
    )["total"] or Decimal("0.00")

    month_pending = max(
        month_sales - month_received,
        Decimal("0.00")
    )

    today_invoices = financial.filter(invoice_date=today)

    today_sales = today_invoices.aggregate(
        total=Sum("grand_total")
    )["total"] or Decimal("0.00")

    daily_rows = financial.filter(
        invoice_date__gte=today - timedelta(days=729),
        invoice_date__lte=today
    ).values("invoice_date").annotate(
        total=Sum("grand_total")
    ).order_by("invoice_date")

    revenue_daily = [
        {
            "date": row["invoice_date"].isoformat(),
            "total": float(row["total"] or 0)
        }
        for row in daily_rows
    ]

    recent_objects = invoices.select_related(
        "customer"
    ).prefetch_related(
        "items"
    ).order_by(
        "-invoice_date", "-created_at"
    )[:6]

    recent_invoices = [
        {
            "id": invoice.pk,
            "number": invoice.invoice_number,
            "customer_id": invoice.customer_id,
            "customer_name": invoice.customer.name,
            "date": invoice.invoice_date.isoformat(),
            "status": invoice.status.lower(),
            "total": float(invoice.grand_total),
            "items_count": invoice.items.count()
        }
        for invoice in recent_objects
    ]

    low_stock = [
        {
            "id": product.pk,
            "name": product.name,
            "category": product.category,
            "stock": product.stock,
            "reorder": 5
        }
        for product in products.filter(
            stock__lte=5
        ).order_by("stock", "name")[:4]
    ]

    top_products = InvoiceItem.objects.filter(
        invoice__in=financial
    ).values(
        "product_id",
        "product__name",
        "product__category"
    ).annotate(
        qty=Sum("quantity")
    ).order_by("-qty")[:5]

    category_rows = products.values(
        "category"
    ).annotate(
        count=Count("id")
    ).order_by("category")

    return JsonResponse({
        "ok": True,
        "role": role,
        "summary": {
            "total_sales": float(total_sales),
            "received_amount": float(received),
            "pending_amount": float(pending),
            "monthly_sales": float(month_sales),
            "monthly_received": float(month_received),
            "monthly_pending": float(month_pending),
            "today_sales": float(today_sales),
            "total_invoices": invoices.count(),
            "active_invoice_count": financial.count(),
            "total_customers": customers.count(),
            "total_products": products.count(),
            "low_stock_count": products.filter(stock__lte=5).count(),
            "paid_invoices": invoices.filter(status="PAID").count(),
            "partial_invoices": invoices.filter(status="PARTIAL").count(),
            "unpaid_invoices": invoices.filter(status="UNPAID").count(),
            "draft_invoices": invoices.filter(status="DRAFT").count()
        },
        "revenue_daily": revenue_daily,
        "collections": {
            "collected": float(month_received),
            "pending": float(month_pending),
            "overdue": 0
        },
        "recent_invoices": recent_invoices,
        "low_stock": low_stock,
        "top_products": [
            {
                "id": row["product_id"],
                "name": row["product__name"],
                "category": row["product__category"],
                "qty": row["qty"]
            }
            for row in top_products
        ],
        "category_counts": [
            {
                "category": row["category"],
                "count": row["count"]
            }
            for row in category_rows
        ],
        "today_invoice_count": today_invoices.count(),
        "generated_at": timezone.now().isoformat()
    })
