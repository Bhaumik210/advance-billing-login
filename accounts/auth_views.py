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
    logout as auth_logout,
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
    OTPResendLimit,
    DistributorProfile,
    Customer,
    Product,
    Invoice,
    InvoiceItem,
    Payment,
)


@never_cache
@ensure_csrf_cookie
def admin_register(request):
    return render(
        request,
        "accounts/admin_register.html"
    )


@never_cache
@require_POST
def admin_register_api(request):
    """Create a normal application Admin user account."""
    if (
        not request.user.is_authenticated
        or not request.user.is_superuser
        or DistributorProfile.objects.filter(user=request.user).exists()
    ):
        return JsonResponse(
            {"success": False, "message": "Only authorized administrators can create Admin accounts."},
            status=403
        )
    if request.content_type == "application/json":
        try:
            data = json.loads(request.body or "{}")
        except (json.JSONDecodeError, UnicodeDecodeError):
            return JsonResponse({"success": False, "message": "Invalid JSON data."}, status=400)
    else:
        data = request.POST

    full_name = str(data.get("full_name", "")).strip()
    username = str(data.get("username", "")).strip()
    email = str(data.get("email", "")).strip().lower()
    password = str(data.get("password", ""))
    confirm_password = str(data.get("confirm_password", ""))

    if not all([full_name, username, email, password, confirm_password]):
        return JsonResponse({"success": False, "message": "All required fields must be filled."}, status=400)

    if password != confirm_password:
        return JsonResponse({"success": False, "message": "Passwords do not match."}, status=400)

    try:
        validate_email(email)
        User._meta.get_field("username").clean(username, None)
        if len(password) < 8:
            raise ValidationError("Password must be at least 8 characters long.")
        elif not re.search(r"[A-Z]", password):
            raise ValidationError("Password must contain at least one uppercase letter.")
        elif not re.search(r"[a-z]", password):
            raise ValidationError("Password must contain at least one lowercase letter.")
        elif not re.search(r"[0-9]", password):
            raise ValidationError("Password must contain at least one number.")

        validate_password(password)
    except ValidationError as error:
        return JsonResponse({"success": False, "message": error.messages}, status=400)

    if User.objects.filter(username__iexact=username).exists():
        return JsonResponse({"success": False, "message": "Username already exists."}, status=400)

    if User.objects.filter(email__iexact=email).exists():
        return JsonResponse({"success": False, "message": "Email already registered."}, status=400)

    name_parts = full_name.split()
    first_name = name_parts[0]
    last_name = " ".join(name_parts[1:])

    try:
        with transaction.atomic():
            user = User.objects.create_user(
                username=username,
                email=email,
                password=password,
                first_name=first_name,
                last_name=last_name,
                is_staff=False,
                is_superuser=False,
            )
    except IntegrityError:
        return JsonResponse({"success": False, "message": "Username or email already exists."}, status=400)

    return JsonResponse({
        "success": True,
        "message": "Admin account registered successfully.",
        "user": {
            "id": user.id,
            "full_name": user.get_full_name(),
            "username": user.username,
            "email": user.email,
        },
    }, status=201)


def admin_login(request):
    if request.method == "POST":
        identifier = request.POST.get("username", "").strip()
        password = request.POST.get("password", "")

        admin_users = User.objects.filter(
            Q(email__iexact=identifier) | Q(username__iexact=identifier),
            is_superuser=True,
        )

        authenticated_user = None

        for admin_candidate in admin_users:
            authenticated_user = authenticate(
                request,
                username=admin_candidate.username,
                password=password,
            )

            if authenticated_user is not None and authenticated_user.is_superuser:
                break

            authenticated_user = None

        if authenticated_user is not None:
            login(request, authenticated_user)
            return redirect("dashboard")

        return render(
            request,
            "accounts/admin_login.html",
            {"error": "Invalid username or password"},
        )

    return render(request, "accounts/admin_login.html")

@require_POST
def admin_login_api(request):
    try:
        data = json.loads(request.body.decode("utf-8"))
    except (json.JSONDecodeError, UnicodeDecodeError):
        return JsonResponse({
            "ok": False,
            "message": "Invalid request data."
        }, status=400)

    if not isinstance(data, dict):
        return JsonResponse({
            "ok": False,
            "message": "Invalid request data."
        }, status=400)

    identifier = str(data.get("email") or data.get("username") or "").strip()
    password = str(data.get("password") or "")

    if not identifier or not password:
        return JsonResponse({
            "ok": False,
            "message": "Username/email and password are required."
        }, status=400)

    candidates = User.objects.filter(
        Q(email__iexact=identifier) | Q(username__iexact=identifier),
        is_superuser=True,
        is_active=True
    )

    for candidate in candidates:
        authenticated_user = authenticate(
            request,
            username=candidate.username,
            password=password
        )

        if authenticated_user and authenticated_user.is_superuser:
            login(request, authenticated_user)
            request.session.set_expiry(60 * 60 * 24 * 30)

            return JsonResponse({
                "ok": True,
                "user": {
                    "email": authenticated_user.email,
                    "username": authenticated_user.username,
                    "name": authenticated_user.get_full_name() or authenticated_user.username,
                    "role": "admin"
                }
            })

    return JsonResponse({
        "ok": False,
        "message": "Username/email or password is incorrect."
    }, status=401)


def auth_session_api(request):
    if request.method != "GET":
        return JsonResponse({
            "ok": False,
            "message": "GET method required."
        }, status=405)

    if not request.user.is_authenticated or not request.user.is_active:
        return JsonResponse({
            "ok": False,
            "authenticated": False,
            "message": "Login required."
        }, status=401)

    user = request.user

    if user.is_superuser:
        return JsonResponse({
            "ok": True,
            "authenticated": True,
            "user": {
                "email": user.email,
                "username": user.username,
                "name": user.get_full_name() or user.username,
                "role": "admin"
            }
        })

    profile = DistributorProfile.objects.filter(
        user=user,
        user__is_superuser=False
    ).first()

    if not profile:
        return JsonResponse({
            "ok": False,
            "authenticated": False,
            "message": "This account has no authorized role."
        }, status=403)

    address_parts = (profile.business_address or "").split("\n", 2)

    return JsonResponse({
        "ok": True,
        "authenticated": True,
        "user": {
            "email": user.email,
            "username": user.username,
            "name": user.get_full_name() or user.username,
            "role": "distributor",
            "business": profile.business_name,
            "address": address_parts[0] if len(address_parts) > 0 else "",
            "city": address_parts[1] if len(address_parts) > 1 else "",
            "state": address_parts[2] if len(address_parts) > 2 else "",
            "phone": profile.phone,
            "gstin": profile.gstin
        }
    })

@never_cache
@ensure_csrf_cookie
def distributor_login(request):
    if request.method == "POST":
        login_value = request.POST.get("username", "").strip()
        password = request.POST.get("password", "")

        candidates = list(User.objects.filter(
            username__iexact=login_value, is_active=True
        ))
        for candidate in User.objects.filter(
            email__iexact=login_value, is_active=True
        ):
            if candidate.pk not in {u.pk for u in candidates}:
                candidates.append(candidate)

        authenticated_user = None
        for candidate in candidates:
            checked_user = authenticate(
                request, username=candidate.username, password=password
            )
            if (
                checked_user is not None
                and checked_user.is_active
                and not checked_user.is_superuser
                and DistributorProfile.objects.filter(user=checked_user).exists()
            ):
                authenticated_user = checked_user
                break

        if authenticated_user is not None:
            login(request, authenticated_user)
            request.session.set_expiry(60 * 60 * 24 * 30)
            request.session.save()
            return redirect("distributor_dashboard")

        return render(request, "accounts/distributor_login.html", {
            "error": "Login failed. Check your username/email and password, and confirm this account is registered as a Distributor."
        })

    return render(request, "accounts/distributor_login.html")



@require_POST
def user_logout(request):
    auth_logout(request)
    messages.success(request, "You have been logged out successfully.")
    return redirect("home")

@ensure_csrf_cookie
def distributor_register(request):

    error = None

    form_data = {
        "name": "",
        "email": "",
        "phone": ""
    }

    if request.method == "POST":

        full_name = request.POST.get(
            "name",
            ""
        ).strip()

        email = request.POST.get(
            "email",
            ""
        ).strip().lower()

        phone = request.POST.get(
            "phone",
            ""
        ).strip()

        password = request.POST.get(
            "password",
            ""
        )

        form_data = {
            "name": full_name,
            "email": email,
            "phone": phone
        }

        if not full_name:

            error = "Full name is required."

        elif len(full_name) < 2:

            error = (
                "Full name must contain "
                "at least 2 characters."
            )

        elif not re.fullmatch(
            r"[A-Za-z ]+",
            full_name
        ):

            error = (
                "Full name should contain "
                "only letters and spaces."
            )

        elif not email:

            error = (
                "Email address is required."
            )

        else:

            try:

                validate_email(email)

            except ValidationError:

                error = (
                    "Enter a valid email address."
                )

        if error is None:

            if not phone:

                error = (
                    "Phone number is required."
                )

            elif not phone.isdigit():

                error = (
                    "Phone number should contain "
                    "only digits."
                )

            elif len(phone) != 10:

                error = (
                    "Phone number must contain "
                    "exactly 10 digits."
                )

        if error is None:

            if not password:

                error = (
                    "Password is required."
                )

            elif len(password) < 8:

                error = (
                    "Password must be at least "
                    "8 characters long."
                )

            elif not re.search(
                r"[A-Z]",
                password
            ):

                error = (
                    "Password must contain "
                    "at least one uppercase letter."
                )

            elif not re.search(
                r"[a-z]",
                password
            ):

                error = (
                    "Password must contain "
                    "at least one lowercase letter."
                )

            elif not re.search(
                r"[0-9]",
                password
            ):

                error = (
                    "Password must contain "
                    "at least one number."
                )

        if error is None:

            if User.objects.filter(
                username=email
            ).exists():

                error = (
                    "This email is already registered."
                )

            elif User.objects.filter(
                email=email
            ).exists():

                error = (
                    "This email is already registered."
                )

        if error is None:

            name_parts = full_name.split(
                " ",
                1
            )

            first_name = name_parts[0]

            if len(name_parts) > 1:
                last_name = name_parts[1]
            else:
                last_name = ""

            with transaction.atomic():

                user = User.objects.create_user(
                    username=email,
                    email=email,
                    password=password,
                    first_name=first_name,
                    last_name=last_name
                )

                DistributorProfile.objects.create(
                    user=user,
                    phone=phone
                )

            messages.success(
                request,
                "Registration successful. "
                "Please login to continue."
            )

            return redirect(
                "distributor_login"
            )

    return render(
        request,
        "accounts/distributor_register.html",
        {
            "error": error,
            "form_data": form_data
        }
    )


def _check_otp_resend_limit(email, purpose):
    """Allow at most 5 OTP emails per hour, with a 60-second cooldown."""
    now = timezone.now()
    limit, _ = OTPResendLimit.objects.get_or_create(
        email=email,
        purpose=purpose,
        defaults={"window_started_at": now},
    )

    if now - limit.window_started_at >= timedelta(hours=1):
        limit.window_started_at = now
        limit.request_count = 0
        limit.last_sent_at = None
        limit.save(update_fields=[
            "window_started_at", "request_count", "last_sent_at"
        ])

    if limit.request_count >= 5:
        return False, "OTP request limit reached. Please try again later."

    if limit.last_sent_at:
        elapsed = (now - limit.last_sent_at).total_seconds()
        if elapsed < 60:
            wait = max(1, int(60 - elapsed))
            return False, f"Please wait {wait} seconds before requesting another OTP."

    return True, None


def _record_otp_send(email, purpose):
    """Record an OTP request only after the email is sent successfully."""
    now = timezone.now()
    limit, _ = OTPResendLimit.objects.get_or_create(
        email=email,
        purpose=purpose,
        defaults={"window_started_at": now},
    )

    if now - limit.window_started_at >= timedelta(hours=1):
        limit.window_started_at = now
        limit.request_count = 0

    limit.request_count += 1
    limit.last_sent_at = now
    limit.save(update_fields=[
        "window_started_at", "request_count", "last_sent_at"
    ])

def generate_otp(request):
    message = None
    error = None

    if request.method == "POST":
        entered_email = request.POST.get("email", "").strip().lower()

        try:
            validate_email(entered_email)
        except ValidationError:
            error = "Please enter a valid email address."
        else:
            user = (
                User.objects.filter(
                    email__iexact=entered_email,
                    distributor_profile__isnull=False
                ).first()
                or User.objects.filter(
                    username__iexact=entered_email,
                    distributor_profile__isnull=False
                ).first()
            )

            if user is None:
                message = "If an account exists with this email, a password reset OTP has been sent."
            else:
                email = user.email.strip().lower()

                if not email:
                    error = "No registered email address is available for this account."
                else:
                    allowed, limit_error = _check_otp_resend_limit(
                        email, "distributor_reset"
                    )

                    if not allowed:
                        error = limit_error
                    else:
                        OTPVerification.objects.filter(
                            created_at__lt=timezone.now() - timedelta(minutes=5)
                        ).delete()

                        OTPVerification.objects.filter(
                            email__iexact=email,
                            purpose="distributor_reset",
                        ).delete()

                        otp_code = str(secrets.randbelow(900000) + 100000)
                        record = OTPVerification.objects.create(
                            email=email,
                            otp_code=otp_code,
                            purpose="distributor_reset",
                        )

                        try:
                            sent = send_mail(
                                subject="Password Reset OTP - Advance Billing System",
                                message=(
                                    f"Your password reset OTP is {otp_code}. "
                                    "It is valid for 5 minutes. "
                                    "If you did not request this, ignore this email."
                                ),
                                from_email=None,
                                recipient_list=[email],
                                fail_silently=False,
                            )

                            if sent != 1:
                                raise Exception("Email backend did not confirm delivery.")

                        except Exception as exc:
                            print("OTP EMAIL ERROR:", repr(exc))
                            record.delete()
                            error = "Unable to send OTP. Please try again later."
                        else:
                            _record_otp_send(email, "distributor_reset")
                            request.session["otp_email"] = email
                            return redirect("verify_otp")

    return render(
        request,
        "accounts/otp_generate.html",
        {"message": message, "error": error}
    )

def verify_otp(request):
    message = None
    error = None

    if request.method == "POST":
        otp_code = request.POST.get("otp", "").strip()
        email = request.session.get("otp_email")

        if not email:
            error = "Please generate an OTP first."
        elif not re.fullmatch(r"[0-9]{6}", otp_code):
            error = "Enter a valid 6-digit OTP."
        else:
            otp_record = (
                OTPVerification.objects
                .filter(email__iexact=email, purpose="distributor_reset")
                .order_by("-created_at")
                .first()
            )

            if otp_record is None:
                error = "OTP not found. Please generate a new OTP."
            elif otp_record.is_expired():
                otp_record.delete()
                request.session.pop("otp_email", None)
                request.session.pop("otp_verified", None)
                error = "OTP has expired. Please generate a new OTP."
            elif otp_record.otp_code == otp_code:
                request.session["otp_verified"] = True
                request.session["otp_verified_email"] = email
                return redirect("forgot_password")
            else:
                otp_record.attempts += 1
                if otp_record.attempts >= 5:
                    otp_record.delete()
                    request.session.pop("otp_email", None)
                    request.session.pop("otp_verified", None)
                    error = "Too many incorrect attempts. Generate a new OTP."
                else:
                    otp_record.save(update_fields=["attempts"])
                    error = (
                        f"Invalid OTP. Attempts remaining: "
                        f"{5 - otp_record.attempts}."
                    )

    return render(
        request,
        "accounts/otp_verify.html",
        {"message": message, "error": error}
    )


def forgot_password(request):
    error = None
    email = request.session.get("otp_verified_email")

    if not request.session.get("otp_verified") or not email:
        return redirect("generate_otp")

    otp_record = (
        OTPVerification.objects
        .filter(email__iexact=email, purpose="distributor_reset")
        .order_by("-created_at")
        .first()
    )

    if otp_record is None or otp_record.is_expired():
        if otp_record is not None:
            otp_record.delete()
        request.session.pop("otp_email", None)
        request.session.pop("otp_verified", None)
        request.session.pop("otp_verified_email", None)
        return redirect("generate_otp")

    if request.method == "POST":
        new_password = request.POST.get("new_password", "")
        confirm_password = request.POST.get("confirm_password", "")

        if not new_password or not confirm_password:
            error = "Please fill in both password fields."
        elif new_password != confirm_password:
            error = "Passwords do not match."
        else:
            user = User.objects.filter(
                email__iexact=email,
                distributor_profile__isnull=False
            ).first()

            if user is None:
                error = "Distributor account not found."
            else:
                try:
                    validate_password(new_password, user)
                except ValidationError as exc:
                    error = " ".join(exc.messages)
                else:
                    with transaction.atomic():
                        user.set_password(new_password)
                        user.save(update_fields=["password"])
                        otp_record.delete()

                    request.session.pop("otp_email", None)
                    request.session.pop("otp_verified", None)
                    request.session.pop("otp_verified_email", None)
                    request.session.pop("otp_attempts", None)
    
                    messages.success(
                        request,
                        "Password reset successfully. Please log in with your new password."
                    )
                    return redirect("distributor_login")

    return render(
        request,
        "accounts/forgot_password.html",
        {"error": error, "email": email}
    )

def _get_application_admin(email):
    """Return an application Admin account by superuser status."""
    return User.objects.filter(
        email__iexact=email,
        is_superuser=True,
    ).order_by("id").first()


def admin_generate_otp(request):
    message = None
    error = None

    if request.method == "POST":
        email = request.POST.get("email", "").strip().lower()

        try:
            validate_email(email)
        except ValidationError:
            error = "Please enter a valid email address."
        else:
            allowed, limit_error = _check_otp_resend_limit(
                email, "admin_reset"
            )

            if not allowed:
                error = limit_error
            else:
                admin_user = _get_application_admin(email)

                if admin_user:
                    OTPVerification.objects.filter(
                        created_at__lt=timezone.now() - timedelta(minutes=5)
                    ).delete()

                    OTPVerification.objects.filter(
                        email__iexact=email,
                        purpose="admin_reset",
                    ).delete()

                    otp_code = str(secrets.randbelow(900000) + 100000)
                    record = OTPVerification.objects.create(
                        email=email,
                        otp_code=otp_code,
                        purpose="admin_reset",
                    )

                    try:
                        sent = send_mail(
                            subject="Admin Password Reset OTP - Advance Billing System",
                            message=(
                                f"Your Admin password reset OTP is {otp_code}. "
                                "It is valid for 5 minutes. "
                                "If you did not request this, ignore this email."
                            ),
                            from_email=None,
                            recipient_list=[email],
                            fail_silently=False,
                        )
                        if sent != 1:
                            raise Exception("Email backend did not confirm delivery.")
                    except Exception as exc:
                        print("OTP EMAIL ERROR:", repr(exc))
                        record.delete()
                        error = "Unable to send OTP. Please try again later."
                    else:
                        _record_otp_send(email, "admin_reset")
                        request.session["admin_otp_email"] = email
                        request.session.pop("admin_otp_verified", None)
                        request.session.pop("admin_otp_verified_email", None)
                        request.session.pop("admin_otp_verified_at", None)
                        return redirect("admin_verify_otp")
                else:
                    message = (
                        "If this email belongs to an Admin account, "
                        "an OTP has been sent."
                    )

    return render(
        request,
        "accounts/admin_otp_generate.html",
        {"message": message, "error": error}
    )


def admin_verify_otp(request):
    email = request.session.get("admin_otp_email", "")
    error = None

    if not email:
        messages.error(request, "Please request an Admin OTP first.")
        return redirect("admin_generate_otp")

    if request.method == "POST":
        otp_code = request.POST.get("otp", "").strip()

        if not re.fullmatch(r"[0-9]{6}", otp_code):
            error = "Enter a valid 6-digit OTP."
        else:
            admin_user = _get_application_admin(email)
            otp_record = (
                OTPVerification.objects
                .filter(email__iexact=email, purpose="admin_reset")
                .order_by("-created_at")
                .first()
            )

            if admin_user is None:
                error = "Admin account not found. Please request a new OTP."
            elif otp_record is None:
                error = "OTP not found. Please request a new OTP."
            elif otp_record.is_expired():
                otp_record.delete()
                request.session.pop("admin_otp_email", None)
                request.session.pop("admin_otp_verified", None)
                request.session.pop("admin_otp_verified_email", None)
                error = "OTP has expired. Please generate a new OTP."
            elif otp_record.attempts >= 5:
                otp_record.delete()
                request.session.pop("admin_otp_email", None)
                request.session.pop("admin_otp_verified", None)
                request.session.pop("admin_otp_verified_email", None)
                error = "Too many incorrect attempts. Generate a new OTP."
            elif otp_record.otp_code != otp_code:
                otp_record.attempts += 1
                if otp_record.attempts >= 5:
                    otp_record.delete()
                    request.session.pop("admin_otp_email", None)
                    request.session.pop("admin_otp_verified", None)
                    request.session.pop("admin_otp_verified_email", None)
                    error = "Too many incorrect attempts. Generate a new OTP."
                else:
                    otp_record.save(update_fields=["attempts"])
                    error = (
                        f"Invalid OTP. Attempts remaining: "
                        f"{5 - otp_record.attempts}."
                    )
            else:
                request.session["admin_otp_verified"] = True
                request.session["admin_otp_verified_email"] = email
                request.session["admin_otp_verified_at"] = timezone.now().timestamp()
                return redirect("admin_forgot_password")

    return render(
        request,
        "accounts/admin_otp_verify.html",
        {"error": error, "email": email}
    )


def admin_forgot_password(request):
    email = request.session.get("admin_otp_email", "")
    verified = (
        request.session.get("admin_otp_verified") is True
        and request.session.get("admin_otp_verified_email") == email
        and bool(email)
    )

    if not verified:
        messages.error(request, "Please verify your Admin OTP first.")
        if email:
            return redirect("admin_verify_otp")
        return redirect("admin_generate_otp")

    verified_at = request.session.get("admin_otp_verified_at")

    try:
        verified_at = float(verified_at)
    except (TypeError, ValueError):
        verified_at = None

    current_time = timezone.now().timestamp()

    if (
        verified_at is None
        or current_time < verified_at
        or current_time - verified_at > 300
    ):
        request.session.pop("admin_otp_email", None)
        request.session.pop("admin_otp_verified", None)
        request.session.pop("admin_otp_verified_email", None)
        request.session.pop("admin_otp_verified_at", None)
        messages.error(
            request,
            "Verification session expired. Please generate a new OTP."
        )
        return redirect("admin_generate_otp")

    error = None

    if request.method == "POST":
        new_password = request.POST.get("new_password", "")
        confirm_password = request.POST.get("confirm_password", "")

        if not new_password or not confirm_password:
            error = "Please fill in both password fields."
        elif new_password != confirm_password:
            error = "Passwords do not match."
        else:
            admin_user = _get_application_admin(email)
            otp_record = (
                OTPVerification.objects
                .filter(email__iexact=email, purpose="admin_reset")
                .order_by("-created_at")
                .first()
            )

            if admin_user is None:
                error = "Admin account not found. Please start again."
            elif otp_record is None:
                error = "OTP verification expired. Please request a new OTP."
            elif otp_record.is_expired():
                otp_record.delete()
                request.session.pop("admin_otp_email", None)
                request.session.pop("admin_otp_verified", None)
                request.session.pop("admin_otp_verified_email", None)
                request.session.pop("admin_otp_verified_at", None)
                error = "OTP verification expired. Please request a new OTP."
            else:
                try:
                    validate_password(new_password, admin_user)
                except ValidationError as exc:
                    error = " ".join(exc.messages)
                else:
                    with transaction.atomic():
                        admin_user.set_password(new_password)
                        admin_user.save(update_fields=["password"])
                        otp_record.delete()

                    request.session.pop("admin_otp_email", None)
                    request.session.pop("admin_otp_verified", None)
                    request.session.pop("admin_otp_verified_email", None)
                    request.session.pop("admin_otp_verified_at", None)
                    request.session.pop("admin_otp_attempts", None)

                    messages.success(
                        request,
                        "Admin password reset successfully. Please log in."
                    )
                    return redirect("admin_login")

    return render(
        request,
        "accounts/admin_forgot_password.html",
        {"error": error}
    )



@distributor_required
def distributor_profile(request):
    # Fetch the complete profile so business details and logo
    # are available to distributor_profile.html.
    profile, created = DistributorProfile.objects.get_or_create(
        user=request.user,
        defaults={"phone": ""}
    )

    phone = profile.phone or "Not added"

    return render(
        request,
        "accounts/distributor_profile.html",
        {
            "profile": profile,
            "phone": phone,
        }
    )


@distributor_required
def edit_distributor_profile(request):
    user = request.user

    profile, created = DistributorProfile.objects.get_or_create(
        user=user,
        defaults={"phone": ""}
    )

    error = None
    form_data = {
        "name": user.get_full_name(),
        "email": user.email,
        "phone": profile.phone or "",
        "business_name": profile.business_name or "",
        "business_address": profile.business_address or "",
        "gstin": profile.gstin or "",
    }

    if request.method == "POST":
        full_name = request.POST.get("name", "").strip()
        email = request.POST.get("email", "").strip().lower()
        phone = request.POST.get("phone", "").strip()
        business_name = request.POST.get("business_name", "").strip()
        business_address = request.POST.get("business_address", "").strip()
        gstin = request.POST.get("gstin", "").strip().upper()
        logo_file = request.FILES.get("logo")

        form_data = {
            "name": full_name,
            "email": email,
            "phone": phone,
            "business_name": business_name,
            "business_address": business_address,
            "gstin": gstin,
        }

        # Validate personal information.
        if not full_name:
            error = "Full name is required."
        elif len(full_name) < 2:
            error = "Full name must contain at least 2 characters."
        elif not re.fullmatch(r"[A-Za-z ]+", full_name):
            error = "Full name should contain only letters and spaces."
        elif not email:
            error = "Email address is required."
        else:
            try:
                validate_email(email)
            except ValidationError:
                error = "Enter a valid email address."

        if error is None:
            duplicate_email = (
                User.objects
                .filter(email__iexact=email)
                .exclude(id=user.id)
                .exists()
            )
            if duplicate_email:
                error = "This email is already used by another account."

        if error is None:
            if not phone:
                error = "Phone number is required."
            elif not phone.isdigit():
                error = "Phone number should contain only digits."
            elif len(phone) != 10:
                error = "Phone number must contain exactly 10 digits."

        # Validate optional business information.
        if error is None and len(business_name) > 150:
            error = "Business name cannot exceed 150 characters."

        if error is None and gstin:
            gstin_pattern = r"^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$"
            if not re.fullmatch(gstin_pattern, gstin):
                error = "Enter a valid 15-character GSTIN, or leave it blank."

        # Validate uploaded logo, if a new file was selected.
        if error is None and logo_file:
            if logo_file.size > 2 * 1024 * 1024:
                error = "Company logo must be 2 MB or smaller."
            else:
                try:
                    logo_image = Image.open(logo_file)
                    image_format = logo_image.format
                    logo_image.verify()

                    if image_format not in {"JPEG", "PNG", "WEBP"}:
                        error = "Logo must be a JPG, JPEG, PNG, or WEBP image."
                    else:
                        logo_file.seek(0)
                except (OSError, ValueError):
                    error = "Please upload a valid image file."

        if error is None:
            name_parts = full_name.split(" ", 1)
            user.first_name = name_parts[0]
            user.last_name = name_parts[1] if len(name_parts) > 1 else ""
            user.email = email

            profile.phone = phone
            profile.business_name = business_name
            profile.business_address = business_address
            profile.gstin = gstin

            # Keep the existing logo when no new logo is uploaded.
            if logo_file:
                profile.logo = logo_file

            with transaction.atomic():
                user.save()
                profile.save()

            messages.success(request, "Profile updated successfully.")
            return redirect("distributor_profile")

    return render(
        request,
        "accounts/edit_distributor_profile.html",
        {
            "error": error,
            "profile": profile,
            "form_data": form_data,
        }
    )
















# ============================================================
# DISTRIBUTOR JSON API
# ============================================================

@require_POST
def distributor_register_api(request):
    try:
        data = json.loads(request.body.decode("utf-8"))
    except (json.JSONDecodeError, UnicodeDecodeError):
        return JsonResponse({"code": "INVALID_JSON", "message": "Invalid request data."}, status=400)

    full_name = str(data.get("name", "")).strip()
    email = str(data.get("email", "")).strip().lower()
    phone = re.sub(r"\D", "", str(data.get("phone", "")))
    password = str(data.get("password", ""))
    business = str(data.get("business", "")).strip()
    address = str(data.get("address", "")).strip()
    city = str(data.get("city", "")).strip()
    state = str(data.get("state", "")).strip()
    gstin = str(data.get("gstin", "")).strip().upper()

    if len(full_name) < 2:
        return JsonResponse({"code": "INVALID_NAME", "message": "Enter your full name."}, status=400)

    try:
        validate_email(email)
    except ValidationError:
        return JsonResponse({"code": "INVALID_EMAIL", "message": "Enter a valid email."}, status=400)

    if len(phone) != 10:
        return JsonResponse({"code": "INVALID_PHONE", "message": "Enter a valid 10-digit phone number."}, status=400)

    if (
        len(password) < 8
        or not re.search(r"[A-Z]", password)
        or not re.search(r"[a-z]", password)
        or not re.search(r"\d", password)
    ):
        return JsonResponse({
            "code": "WEAK_PASSWORD",
            "message": "Password must contain at least 8 characters, uppercase, lowercase and a number."
        }, status=400)

    if len(business) > 150 or len(gstin) > 15:
        return JsonResponse({"code": "INVALID_DETAILS", "message": "Business name or GSTIN is too long."}, status=400)

    if User.objects.filter(Q(username__iexact=email) | Q(email__iexact=email)).exists():
        return JsonResponse({"code": "EMAIL_EXISTS", "message": "This email is already registered."}, status=409)

    full_address = "\n".join([address, city, state]).strip()

    try:
        with transaction.atomic():
            user = User.objects.create_user(
                username=email,
                email=email,
                password=password,
                first_name=full_name
            )
            DistributorProfile.objects.create(
                user=user,
                phone=phone,
                business_name=business,
                business_address=full_address,
                gstin=gstin
            )
    except IntegrityError:
        return JsonResponse({"code": "EMAIL_EXISTS", "message": "This email is already registered."}, status=409)

    return JsonResponse({"ok": True, "email": email}, status=201)


@require_POST
def distributor_login_api(request):
    try:
        data = json.loads(request.body.decode("utf-8"))
    except (json.JSONDecodeError, UnicodeDecodeError):
        return JsonResponse({"code": "INVALID_JSON", "message": "Invalid request data."}, status=400)

    email = str(data.get("email", "")).strip().lower()
    password = str(data.get("password", ""))

    user_record = User.objects.filter(email__iexact=email, is_active=True).first()

    if not user_record:
        return JsonResponse({"code": "BAD_CREDENTIALS", "message": "Email or password is incorrect."}, status=401)

    authenticated_user = authenticate(
        request,
        username=user_record.username,
        password=password
    )

    if authenticated_user is None:
        return JsonResponse({"code": "BAD_CREDENTIALS", "message": "Email or password is incorrect."}, status=401)

    profile = DistributorProfile.objects.filter(
        user=authenticated_user,
        user__is_superuser=False
    ).first()

    if not profile:
        return JsonResponse({
            "code": "NOT_DISTRIBUTOR",
            "message": "This account is not registered as a Distributor."
        }, status=403)

    login(request, authenticated_user)
    request.session.set_expiry(60 * 60 * 24 * 30)

    address_parts = (profile.business_address or "").split("\n", 2)

    return JsonResponse({
        "ok": True,
        "user": {
            "email": authenticated_user.email,
            "name": authenticated_user.get_full_name() or authenticated_user.username,
            "role": "distributor",
            "business": profile.business_name,
            "address": address_parts[0] if len(address_parts) > 0 else "",
            "city": address_parts[1] if len(address_parts) > 1 else "",
            "state": address_parts[2] if len(address_parts) > 2 else "",
            "phone": profile.phone,
            "gstin": profile.gstin,
            "joined": profile.created_at.date().isoformat()
        }
    })