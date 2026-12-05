from django.contrib import admin

from .models import (
    Customer,
    Product,
    DistributorProfile,
    Invoice,
    InvoiceItem,
    Payment,
)


@admin.register(Customer)
class CustomerAdmin(admin.ModelAdmin):
    list_display = ("name", "email", "phone", "distributor", "created_at")
    search_fields = ("name", "email", "phone")
    list_filter = ("distributor",)


@admin.register(Product)
class ProductAdmin(admin.ModelAdmin):
    list_display = ("name", "category", "price", "stock", "gst_rate", "distributor")
    search_fields = ("name", "category")
    list_filter = ("category", "distributor")


@admin.register(DistributorProfile)
class DistributorProfileAdmin(admin.ModelAdmin):
    list_display = ("user", "business_name", "phone", "gstin")
    search_fields = ("user__username", "user__email", "business_name", "phone")


class InvoiceItemInline(admin.TabularInline):
    model = InvoiceItem
    extra = 1
    fields = (
        "product",
        "quantity",
        "unit_price",
        "gst_rate",
        "discount_rate",
        "discount_amount",
        "line_total",
    )


class PaymentInline(admin.TabularInline):
    model = Payment
    extra = 0
    fields = ("amount", "payment_date", "payment_method", "reference", "notes")


@admin.register(Invoice)
class InvoiceAdmin(admin.ModelAdmin):
    list_display = (
        "invoice_number",
        "customer",
        "invoice_date",
        "grand_total",
        "status",
        "distributor",
    )
    search_fields = ("invoice_number", "customer__name", "customer__email")
    list_filter = ("status", "invoice_date", "distributor")
    date_hierarchy = "invoice_date"
    inlines = [InvoiceItemInline, PaymentInline]



@admin.register(Payment)
class PaymentAdmin(admin.ModelAdmin):
    list_display = ("invoice", "amount", "payment_date", "payment_method", "reference")
    search_fields = ("invoice__invoice_number", "reference")
    list_filter = ("payment_method", "payment_date")


from django.contrib.auth.models import User
from django.contrib.auth.admin import UserAdmin
from django.core.exceptions import ObjectDoesNotExist


class DistributorProfileInline(admin.StackedInline):
    model = DistributorProfile
    extra = 1
    max_num = 1
    can_delete = False
    fields = (
        "phone",
        "business_name",
        "business_address",
        "gstin",
        "logo",
    )


class CustomUserAdmin(UserAdmin):
    inlines = (DistributorProfileInline,)


admin.site.unregister(User)
admin.site.register(User, CustomUserAdmin)
