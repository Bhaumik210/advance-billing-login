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

from django.contrib.auth.decorators import login_required
from .decorators import distributor_required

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


@distributor_required
def create_invoice(request):

    error = None

    created_invoice = None
    created_invoice_id = request.GET.get("created_invoice", "").strip()
    allowed_invoice_ids = request.session.get("created_invoice_ids", [])

    if (
        created_invoice_id.isdigit()
        and int(created_invoice_id) in allowed_invoice_ids
    ):
        created_invoice = Invoice.objects.filter(pk=created_invoice_id, distributor=request.user.distributor_profile).first()

    customers = Customer.objects.filter(distributor=request.user.distributor_profile).order_by(
        "name"
    )

    products = Product.objects.filter(distributor=request.user.distributor_profile).order_by(
        "name"
    )

    selected_customer = ""

    rows = [
        {
            "product_id": "",
            "quantity": "1",
            "discount_rate": "0"
        }
    ]

    if request.method == "POST":

        selected_customer = request.POST.get(
            "customer",
            ""
        ).strip()

        product_ids = request.POST.getlist(
            "product_id"
        )

        quantity_values = request.POST.getlist(
            "quantity"
        )

        submitted_discount_values = request.POST.getlist(
            "discount_rate"
        )

        # Backward compatibility:
        # If the form does not submit discount fields,
        # treat every product row as having 0% discount.
        if submitted_discount_values:

            discount_values = submitted_discount_values

        else:

            discount_values = [
                "0"
                for _ in product_ids
            ]

        rows = []

        row_count = max(
            len(product_ids),
            len(quantity_values),
            len(discount_values)
        )

        for index in range(row_count):

            product_id = (
                product_ids[index]
                if index < len(product_ids)
                else ""
            )

            quantity = (
                quantity_values[index]
                if index < len(quantity_values)
                else "1"
            )

            discount_rate = (
                discount_values[index]
                if index < len(discount_values)
                else "0"
            )

            rows.append(
                {
                    "product_id": product_id,
                    "quantity": quantity,
                    "discount_rate": discount_rate
                }
            )

        if not rows:

            rows = [
                {
                    "product_id": "",
                    "quantity": "1",
                    "discount_rate": "0"
                }
            ]

        customer = None

        if selected_customer.isdigit():

            customer = Customer.objects.filter(id=selected_customer, distributor=request.user.distributor_profile).first()

        if customer is None:

            error = (
                "Please select a valid customer."
            )

        elif not product_ids:

            error = (
                "Please add at least one product."
            )

        elif len(product_ids) != len(quantity_values):

            error = (
                "Invalid product rows. "
                "Please try again."
            )

        elif (
            submitted_discount_values
            and len(submitted_discount_values) != len(product_ids)
        ):

            error = (
                "Invalid discount rows. "
                "Please try again."
            )

        validated_items = []

        if error is None:

            for index, (
                product_id,
                quantity_value,
                discount_value
            ) in enumerate(
                zip(
                    product_ids,
                    quantity_values,
                    discount_values
                ),
                start=1
            ):

                if not product_id.strip():

                    error = (
                        f"Please select a product "
                        f"in row {index}."
                    )

                    break

                if not product_id.isdigit():

                    error = (
                        f"Invalid product in row {index}."
                    )

                    break

                if not quantity_value.strip():

                    error = (
                        f"Quantity is required "
                        f"in row {index}."
                    )

                    break

                if not quantity_value.isdigit():

                    error = (
                        f"Quantity must be a whole number "
                        f"in row {index}."
                    )

                    break

                quantity = int(
                    quantity_value
                )

                if quantity <= 0:

                    error = (
                        f"Quantity must be greater than "
                        f"zero in row {index}."
                    )

                    break

                # Validate discount percentage.
                if not discount_value.strip():

                    error = (
                        f"Discount percentage is required "
                        f"in row {index}."
                    )

                    break

                try:

                    discount_rate = Decimal(
                        discount_value
                    )

                    if not discount_rate.is_finite():

                        error = (
                            f"Enter a valid discount percentage "
                            f"in row {index}."
                        )

                        break

                    if discount_rate < 0:

                        error = (
                            f"Discount cannot be negative "
                            f"in row {index}."
                        )

                        break

                    if discount_rate > 100:

                        error = (
                            f"Discount cannot be greater than "
                            f"100% in row {index}."
                        )

                        break

                    discount_rate = discount_rate.quantize(
                        Decimal("0.01"),
                        rounding=ROUND_HALF_UP
                    )

                except (
                    InvalidOperation,
                    TypeError,
                    ValueError
                ):

                    error = (
                        f"Enter a valid discount percentage "
                        f"in row {index}."
                    )

                    break

                product = Product.objects.filter(id=product_id, distributor=request.user.distributor_profile).first()

                if product is None:

                    error = (
                        f"Selected product in row "
                        f"{index} does not exist."
                    )

                    break

                try:

                    unit_price = Decimal(
                        str(product.price)
                    )

                    gst_rate = Decimal(
                        str(product.gst_rate)
                    )

                    if (
                        not unit_price.is_finite()
                        or unit_price <= 0
                    ):

                        error = (
                            f"Invalid price for "
                            f"{product.name}."
                        )

                        break

                    if (
                        not gst_rate.is_finite()
                        or gst_rate < 0
                        or gst_rate > 100
                    ):

                        error = (
                            f"Invalid GST rate for "
                            f"{product.name}."
                        )

                        break

                except (
                    InvalidOperation,
                    TypeError,
                    ValueError
                ):

                    error = (
                        f"Invalid price or GST for "
                        f"{product.name}."
                    )

                    break

                # 1. Calculate original line subtotal.
                line_subtotal = (
                    unit_price * quantity
                ).quantize(
                    Decimal("0.01"),
                    rounding=ROUND_HALF_UP
                )

                # 2. Calculate discount amount.
                discount_amount = (
                    line_subtotal
                    * discount_rate
                    / Decimal("100")
                ).quantize(
                    Decimal("0.01"),
                    rounding=ROUND_HALF_UP
                )

                # 3. Calculate taxable amount after discount.
                taxable_amount = (
                    line_subtotal - discount_amount
                ).quantize(
                    Decimal("0.01"),
                    rounding=ROUND_HALF_UP
                )

                # 4. Calculate GST on taxable amount.
                line_gst = (
                    taxable_amount
                    * gst_rate
                    / Decimal("100")
                ).quantize(
                    Decimal("0.01"),
                    rounding=ROUND_HALF_UP
                )

                # 5. Calculate final product row total.
                line_final_total = (
                    taxable_amount + line_gst
                ).quantize(
                    Decimal("0.01"),
                    rounding=ROUND_HALF_UP
                )

                validated_items.append(
                    {
                        "product": product,
                        "quantity": quantity,
                        "unit_price": unit_price,
                        "gst_rate": gst_rate,
                        "discount_rate": discount_rate,
                        "line_total": line_subtotal,
                        "discount_amount": discount_amount,
                        "taxable_amount": taxable_amount,
                        "line_gst": line_gst,
                        "line_final_total": line_final_total
                    }
                )

        if error is None:

            # Total before discount.
            subtotal = sum(
                (
                    item["line_total"]
                    for item in validated_items
                ),
                Decimal("0.00")
            ).quantize(
                Decimal("0.01"),
                rounding=ROUND_HALF_UP
            )

            # Total discount across all product rows.
            total_discount = sum(
                (
                    item["discount_amount"]
                    for item in validated_items
                ),
                Decimal("0.00")
            ).quantize(
                Decimal("0.01"),
                rounding=ROUND_HALF_UP
            )

            # Total taxable amount after discount.
            taxable_amount = (
                subtotal - total_discount
            ).quantize(
                Decimal("0.01"),
                rounding=ROUND_HALF_UP
            )

            # Total GST after applying discounts.
            gst_amount = sum(
                (
                    item["line_gst"]
                    for item in validated_items
                ),
                Decimal("0.00")
            ).quantize(
                Decimal("0.01"),
                rounding=ROUND_HALF_UP
            )

            # Final invoice amount.
            grand_total = (
                taxable_amount + gst_amount
            ).quantize(
                Decimal("0.01"),
                rounding=ROUND_HALF_UP
            )

            invoice_number = (
                f"INV-{timezone.localdate():%Y%m%d}-"
                f"{uuid4().hex[:8].upper()}"
            )

            with transaction.atomic():

                invoice = Invoice.objects.create(
                    distributor=request.user.distributor_profile,
                    invoice_number=invoice_number,
                    customer=customer,
                    subtotal=subtotal,
                    discount_amount=total_discount,
                    gst_amount=gst_amount,
                    grand_total=grand_total,
                    status="UNPAID"
                )

                invoice_items = []

                for item in validated_items:

                    invoice_items.append(
                        InvoiceItem(
                            invoice=invoice,
                            product=item["product"],
                            quantity=item["quantity"],
                            unit_price=item["unit_price"],
                            gst_rate=item["gst_rate"],
                            discount_rate=item["discount_rate"],
                            discount_amount=item["discount_amount"],
                            line_total=item["line_total"]
                        )
                    )

                InvoiceItem.objects.bulk_create(
                    invoice_items
                )


            # Generate and save QR code for the newly created invoice.
            from io import BytesIO
            import qrcode
            from django.core.files.base import ContentFile
            from django.urls import reverse

            qr_buffer = None

            try:
                qr_payload = request.build_absolute_uri(
                    reverse("invoice_detail", args=[invoice.pk])
                )

                qr_image = qrcode.make(qr_payload)
                qr_buffer = BytesIO()
                qr_image.save(qr_buffer, format="PNG")

                invoice.qr_code.save(
                    f"{invoice.invoice_number}.png",
                    ContentFile(qr_buffer.getvalue()),
                    save=True,
                )

            except Exception:
                messages.warning(
                    request,
                    (
                        f"Invoice {invoice.invoice_number} was created "
                        "successfully, but its QR code could not be generated. "
                        "You can still open the invoice from the invoice list."
                    )
                )

            finally:
                if qr_buffer is not None:
                    qr_buffer.close()

            created_invoice_ids = request.session.get(
                "created_invoice_ids",
                []
            )

            if not isinstance(created_invoice_ids, list):
                created_invoice_ids = []

            created_invoice_ids.append(invoice.pk)

            request.session["created_invoice_ids"] = (
                created_invoice_ids[-100:]
            )

            messages.success(
                request,
                (
                    f"Invoice {invoice.invoice_number} "
                    f"created successfully. "
                    f"Grand Total: ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¹{grand_total}"
                )
            )

            from django.urls import reverse

            return redirect(
                f"{reverse('create_invoice')}?created_invoice={invoice.pk}"
            )

    return render(
        request,
        "accounts/create_invoice.html",
        {
            "customers": customers,
            "products": products,
            "rows": rows,
            "selected_customer": selected_customer,
            "error": error,
            "created_invoice": created_invoice
        }
    )


@distributor_required
def invoice_list(request):
    search_query = request.GET.get("q", "").strip()

    invoices = (
        Invoice.objects.filter(distributor=request.user.distributor_profile)
        .select_related("customer")
        .prefetch_related("items")
        .order_by("-invoice_date", "-id")
    )

    if search_query:
        search_filter = (
            Q(customer__name__icontains=search_query)
            | Q(invoice_number__icontains=search_query)
        )

        if search_query.isdigit():
            search_filter |= Q(pk=int(search_query))

        invoices = invoices.filter(search_filter)

    paginator = Paginator(invoices, 10)
    page_obj = paginator.get_page(request.GET.get("page"))

    return render(
        request,
        "accounts/invoice_list.html",
        {
            "page_obj": page_obj,
            "search_query": search_query,
        }
    )

@distributor_required
def invoice_detail(request, invoice_id):
    invoice = get_object_or_404(
        Invoice.objects.select_related("customer").prefetch_related(
            "items__product"
        ),
        pk=invoice_id, distributor=request.user.distributor_profile
    )

    invoice_items = invoice.items.select_related("product").all()
    payment_history = invoice.payments.order_by("-payment_date", "-id")

    paid_amount = sum(
        (payment.amount for payment in payment_history),
        Decimal("0.00")
    )

    balance = invoice.grand_total - paid_amount

    profile = DistributorProfile.objects.filter(
        user=request.user
    ).first()

    context = {
        "profile": profile,
        "invoice": invoice,
        "invoice_items": invoice_items,
        "payment_history": payment_history,
        "paid_amount": paid_amount,
        "balance": balance,
    }

    return render(request, "accounts/invoice_detail.html", context)


@distributor_required
def invoice_qr_preview(request, invoice_id):
    """Generate a QR code for the selected invoice."""

    from io import BytesIO
    import qrcode
    from django.http import HttpResponse
    from django.urls import reverse

    invoice = get_object_or_404(
        Invoice,
        pk=invoice_id,
        distributor=request.user.distributor_profile,
    )

    qr_payload = request.build_absolute_uri(
        reverse("invoice_detail", args=[invoice.pk])
    )

    qr_image = qrcode.make(qr_payload)
    buffer = BytesIO()
    qr_image.save(buffer, format="PNG")

    response = HttpResponse(buffer.getvalue(), content_type="image/png")
    response["Content-Disposition"] = (
        f'inline; filename="{invoice.invoice_number}-QR.png"'
    )
    response["Cache-Control"] = "no-store"

    buffer.close()
    return response


@distributor_required
def download_invoice_pdf(request, invoice_id):
    """Generate an HTML/CSS styled invoice PDF with QR code."""

    import os
    import tempfile
    from io import BytesIO
    from decimal import Decimal
    from django.conf import settings
    from django.http import HttpResponse
    from django.template.loader import render_to_string
    from django.urls import reverse
    from xhtml2pdf import pisa
    import qrcode

    invoice = get_object_or_404(
        Invoice.objects.select_related("customer").prefetch_related(
            "items__product",
            "payments",
        ),
        pk=invoice_id,
        distributor=request.user.distributor_profile,
    )

    profile = DistributorProfile.objects.filter(
        user=request.user
    ).first()

    business_name = (
        profile.business_name.strip()
        if profile and profile.business_name
        else (
            request.user.get_full_name()
            or request.user.username
            or "Business"
        )
    )

    line_items = []

    for item in invoice.items.select_related("product").all():
        original_total = Decimal(str(item.line_total))
        discount_amount = Decimal(str(item.discount_amount))
        discount_rate = Decimal(str(item.discount_rate))
        gst_rate = Decimal(str(item.gst_rate))

        taxable_amount = original_total - discount_amount

        line_gst = (
            taxable_amount * gst_rate / Decimal("100")
        ).quantize(
            Decimal("0.01"),
            rounding=ROUND_HALF_UP,
        )

        final_line_total = taxable_amount + line_gst

        line_items.append({
            "product_name": item.product.name,
            "quantity": item.quantity,
            "unit_price": f"{Decimal(str(item.unit_price)):,.2f}",
            "discount_rate": f"{discount_rate:.2f}",
            "discount_amount": f"{discount_amount:,.2f}",
            "gst_rate": f"{gst_rate:.2f}",
            "final_line_total": f"{final_line_total:,.2f}",
        })

    subtotal = Decimal(str(invoice.subtotal))
    discount_total = Decimal(str(invoice.discount_amount))
    taxable_total = subtotal - discount_total
    gst_total = Decimal(str(invoice.gst_amount))
    grand_total = Decimal(str(invoice.grand_total))

    payment_history = invoice.payments.order_by(
        "-payment_date", "-id"
    )

    paid_amount = sum(
        (Decimal(str(payment.amount)) for payment in payment_history),
        Decimal("0.00"),
    )

    balance = grand_total - paid_amount

    payment_rows = []

    for payment in payment_history:
        payment_rows.append({
            "date": payment.payment_date.strftime("%d %b %Y"),
            "amount": f"{Decimal(str(payment.amount)):,.2f}",
            "method": payment.get_payment_method_display(),
            "reference": payment.reference or "-",
        })

    qr_payload = request.build_absolute_uri(
        reverse("invoice_detail", args=[invoice.pk])
    )

    qr_image_path = None
    pdf_buffer = BytesIO()

    try:
        qr = qrcode.make(qr_payload)

        with tempfile.NamedTemporaryFile(
            suffix=".png",
            delete=False,
        ) as qr_file:
            qr_image_path = qr_file.name

        qr.save(qr_image_path)

        logo_url = ""
        if profile and profile.logo:
            try:
                logo_url = profile.logo.url
            except Exception:
                logo_url = ""

        context = {
            "invoice": invoice,
            "profile": profile,
            "business_name": business_name,
            "business_address": profile.business_address if profile else "",
            "business_phone": profile.phone if profile else "",
            "business_email": request.user.email,
            "business_gstin": profile.gstin if profile else "",
            "logo_url": logo_url,
            "invoice_heading": (
                "DRAFT INVOICE"
                if invoice.status == "DRAFT"
                else "TAX INVOICE"
            ),
            "line_items": line_items,
            "subtotal": f"{subtotal:,.2f}",
            "discount_total": f"{discount_total:,.2f}",
            "taxable_total": f"{taxable_total:,.2f}",
            "gst_total": f"{gst_total:,.2f}",
            "grand_total": f"{grand_total:,.2f}",
            "paid_amount": f"{paid_amount:,.2f}",
            "balance": f"{balance:,.2f}",
            "payment_rows": payment_rows,
            "qr_image_url": qr_image_path,
        }

        html = render_to_string(
            "accounts/invoice_pdf.html",
            context,
            request=request,
        )

        def link_callback(uri, rel):
            if not uri:
                return uri

            if os.path.isabs(uri) and os.path.exists(uri):
                return uri

            media_url = settings.MEDIA_URL
            if uri.startswith(media_url):
                relative_path = uri[len(media_url):].lstrip("/\\")
                local_path = os.path.join(
                    str(settings.MEDIA_ROOT),
                    relative_path,
                )
                if os.path.exists(local_path):
                    return local_path

            return uri

        pdf_result = pisa.CreatePDF(
            html,
            dest=pdf_buffer,
            link_callback=link_callback,
            encoding="UTF-8",
        )

        if pdf_result.err:
            raise RuntimeError(
                "HTML-to-PDF conversion failed."
            )

        response = HttpResponse(
            pdf_buffer.getvalue(),
            content_type="application/pdf",
        )

        response["Content-Disposition"] = (
            f'attachment; filename="{invoice.invoice_number}.pdf"'
        )

        return response

    finally:
        pdf_buffer.close()

        if qr_image_path and os.path.exists(qr_image_path):
            os.remove(qr_image_path)
