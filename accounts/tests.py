from datetime import timedelta
from decimal import Decimal

from django.contrib.auth.models import User
from django.test import TestCase, Client, override_settings
from django.urls import reverse
from django.utils import timezone

from .models import (
    OTPVerification,
    DistributorProfile,
    Customer,
    Invoice,
    Payment,
)


class OTPVerificationTests(TestCase):

    def test_otp_expires_after_five_minutes(self):
        otp = OTPVerification.objects.create(
            email="otp@example.com",
            otp_code="123456",
            purpose="distributor_reset",
        )
        OTPVerification.objects.filter(pk=otp.pk).update(
            created_at=timezone.now() - timedelta(minutes=6)
        )
        otp.refresh_from_db()
        self.assertTrue(otp.is_expired())

    def test_new_otp_is_not_expired(self):
        otp = OTPVerification.objects.create(
            email="fresh@example.com",
            otp_code="654321",
            purpose="distributor_reset",
        )
        self.assertFalse(otp.is_expired())


@override_settings(STORAGES={
    "default": {
        "BACKEND": "django.core.files.storage.FileSystemStorage",
    },
    "staticfiles": {
        "BACKEND": "django.contrib.staticfiles.storage.StaticFilesStorage",
    },
})
class InvoicePaymentTests(TestCase):

    def setUp(self):
        self.user = User.objects.create_user(
            username="test_distributor",
            email="distributor@example.com",
            password="StrongTestPass!123",
        )
        self.profile = DistributorProfile.objects.create(
            user=self.user,
            phone="9876543210",
            business_name="Test Business",
        )
        self.customer = Customer.objects.create(
            name="Test Customer",
            email="customer@example.com",
            phone="9876543211",
            address="Test Address",
            distributor=self.profile,
        )
        self.invoice = Invoice.objects.create(
            invoice_number="TEST-INV-001",
            customer=self.customer,
            distributor=self.profile,
            subtotal=Decimal("100.00"),
            grand_total=Decimal("100.00"),
            status="UNPAID",
        )
        self.url = reverse(
            "invoice_payments",
            args=[self.invoice.pk],
        )
        self.client.force_login(self.user)

    def submit_payment(self, amount):
        return self.client.post(
            self.url,
            {
                "amount": str(amount),
                "payment_method": "CASH",
                "payment_date": "2026-11-30",
                "reference": "",
                "notes": "",
            },
        )

    def test_valid_partial_payment_updates_status(self):
        response = self.submit_payment("40.00")
        self.assertEqual(response.status_code, 302)

        self.invoice.refresh_from_db()
        self.assertEqual(self.invoice.status, "PARTIAL")
        self.assertEqual(
            self.invoice.payments.first().amount,
            Decimal("40.00"),
        )

    def test_full_payment_updates_status_to_paid(self):
        response = self.submit_payment("100.00")
        self.assertEqual(response.status_code, 302)

        self.invoice.refresh_from_db()
        self.assertEqual(self.invoice.status, "PAID")

    def test_zero_payment_is_rejected(self):
        response = self.submit_payment("0")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(Payment.objects.count(), 0)

        self.invoice.refresh_from_db()
        self.assertEqual(self.invoice.status, "UNPAID")

    def test_overpayment_is_rejected(self):
        response = self.submit_payment("101.00")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(Payment.objects.count(), 0)

    def test_unauthenticated_user_is_redirected(self):
        client = Client()
        response = client.get(self.url)
        self.assertEqual(response.status_code, 302)

    def test_non_distributor_cannot_access_payments(self):
        regular_user = User.objects.create_user(
            username="regular_user",
            password="StrongTestPass!123",
        )
        client = Client()
        client.force_login(regular_user)

        response = client.get(self.url)
        self.assertEqual(response.status_code, 403)

    def test_distributor_cannot_access_another_distributors_invoice(self):
        another_user = User.objects.create_user(
            username="another_distributor",
            password="StrongTestPass!123",
        )
        another_profile = DistributorProfile.objects.create(
            user=another_user,
            phone="9876543212",
        )
        another_customer = Customer.objects.create(
            name="Other Customer",
            email="other@example.com",
            phone="9876543213",
            address="Other Address",
            distributor=another_profile,
        )
        another_invoice = Invoice.objects.create(
            invoice_number="TEST-INV-002",
            customer=another_customer,
            distributor=another_profile,
            grand_total=Decimal("100.00"),
            status="UNPAID",
        )

        response = self.client.get(
            reverse("invoice_payments", args=[another_invoice.pk])
        )
        self.assertEqual(response.status_code, 404)


class LoginSessionSecurityTests(TestCase):

    def setUp(self):
        self.admin = User.objects.create_superuser(
            username="security_admin",
            email="security_admin@example.com",
            password="StrongAdminPass!123",
        )
        self.regular_user = User.objects.create_user(
            username="security_user",
            password="StrongUserPass!123",
        )

    def test_unauthenticated_user_cannot_access_dashboard(self):
        response = self.client.get(reverse("dashboard"))
        self.assertEqual(response.status_code, 302)
        self.assertIn(reverse("admin_login"), response.url)

    def test_regular_user_cannot_access_admin_dashboard(self):
        self.client.force_login(self.regular_user)
        response = self.client.get(reverse("dashboard"))
        self.assertEqual(response.status_code, 403)

    def test_superuser_can_access_dashboard(self):
        self.client.force_login(self.admin)
        response = self.client.get(reverse("dashboard"))
        self.assertEqual(response.status_code, 200)

    def test_logout_ends_authenticated_session(self):
        self.client.force_login(self.admin)
        self.assertTrue(self.client.session.get("_auth_user_id"))

        response = self.client.post(reverse("logout"))
        self.assertEqual(response.status_code, 302)
        self.assertFalse(self.client.session.get("_auth_user_id"))

        dashboard_response = self.client.get(reverse("dashboard"))
        self.assertEqual(dashboard_response.status_code, 302)

    def test_logout_rejects_get_request(self):
        response = self.client.get(reverse("logout"))
        self.assertEqual(response.status_code, 405)


    def test_dual_role_admin_can_access_distributor_profile(self):
        DistributorProfile.objects.create(
            user=self.admin,
            phone="9876543210",
        )
        self.client.force_login(self.admin)
        response = self.client.get(reverse("distributor_profile"))
        self.assertEqual(response.status_code, 200)

    def test_regular_user_without_distributor_profile_cannot_access_distributor_profile(self):
        self.client.force_login(self.regular_user)
        response = self.client.get(reverse("distributor_profile"))
        self.assertEqual(response.status_code, 403)
