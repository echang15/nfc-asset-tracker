"""Core check-in / check-out business logic, shared by the scan UI, the
manual admin forms and the JSON API."""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import timedelta

from .models import (
    ACTION_CHECK_IN,
    ACTION_CHECK_OUT,
    STATUS_AVAILABLE,
    STATUS_CHECKED_OUT,
    Asset,
    Transaction,
    User,
    db,
    get_bool_setting,
    get_int_setting,
    utcnow,
)
from .utils import format_dt, normalize_uid, status_label


def parse_tag_text(text):
    from .tags import parse_tag_text as _parse

    return _parse(text)

MODE_AUTO = "auto"
MODE_OUT = "out"
MODE_IN = "in"
SCAN_MODES = [MODE_AUTO, MODE_OUT, MODE_IN]


class CheckoutError(Exception):
    pass


@dataclass
class ScanResult:
    ok: bool
    result: str  # checked_out | checked_in | badge | unknown | error
    message: str
    uid: str = ""
    asset: Asset | None = None
    user: User | None = None
    extra: dict = field(default_factory=dict)

    def to_dict(self):
        data = {
            "ok": self.ok,
            "result": self.result,
            "message": self.message,
            "uid": self.uid,
        }
        if self.asset is not None:
            a = self.asset
            data["asset"] = {
                "id": a.id,
                "asset_tag": a.asset_tag,
                "name": a.name,
                "status": a.status,
                "holder": a.holder.full_name if a.holder else None,
                "due_at": format_dt(a.due_at) if a.due_at else None,
            }
        if self.user is not None:
            data["user"] = {"id": self.user.id, "full_name": self.user.full_name}
        data.update(self.extra)
        return data


def loan_days_for(asset):
    if asset.category and asset.category.default_loan_days is not None:
        return asset.category.default_loan_days
    return get_int_setting("default_loan_days", 7)


def default_due_for(asset):
    days = loan_days_for(asset)
    return utcnow() + timedelta(days=days) if days and days > 0 else None


def check_out(asset, user, performed_by=None, due_at=None, method="scan",
              notes=None, use_default_due=True):
    if asset.status != STATUS_AVAILABLE:
        raise CheckoutError(
            f"{asset.name} ({asset.asset_tag}) is marked "
            f"\u201c{status_label(asset.status)}\u201d and cannot be borrowed."
        )
    if not user.is_active:
        raise CheckoutError(f"{user.full_name}'s account is switched off.")
    if due_at is None and use_default_due:
        due_at = default_due_for(asset)
    now = utcnow()
    asset.status = STATUS_CHECKED_OUT
    asset.holder = user
    asset.checked_out_at = now
    asset.due_at = due_at
    tx = Transaction(
        asset=asset,
        user=user,
        performed_by=performed_by or user,
        action=ACTION_CHECK_OUT,
        timestamp=now,
        due_at=due_at,
        condition=asset.condition,
        method=method,
        notes=notes,
    )
    db.session.add(tx)
    return tx


def check_in(asset, performed_by, condition=None, method="scan", notes=None):
    if asset.status != STATUS_CHECKED_OUT or asset.holder is None:
        raise CheckoutError(f"{asset.name} ({asset.asset_tag}) is not checked out.")
    borrower = asset.holder
    if condition:
        asset.condition = condition
    tx = Transaction(
        asset=asset,
        user=borrower,
        performed_by=performed_by,
        action=ACTION_CHECK_IN,
        timestamp=utcnow(),
        condition=asset.condition,
        method=method,
        notes=notes,
    )
    asset.status = STATUS_AVAILABLE
    asset.holder = None
    asset.checked_out_at = None
    asset.due_at = None
    db.session.add(tx)
    return tx


def process_scan(raw_uid, actor, mode=MODE_AUTO, tag_text=None):
    """Handle a tag scanned by ``actor`` and return a ScanResult.

    The caller is responsible for committing the session.
    """
    uid = normalize_uid(raw_uid)
    if not uid:
        return ScanResult(False, "error", "Nothing was read. Please tap the tag again.", uid)

    asset = Asset.query.filter_by(nfc_uid=uid).first()
    if asset is None:
        badge_user = User.query.filter_by(badge_uid=uid).first()
        if badge_user is not None:
            return ScanResult(
                True, "badge", f"Badge of {badge_user.full_name}.", uid,
                user=badge_user,
            )
        msg = "This tag is not registered."
        extra = {"can_register": bool(actor.is_admin)}
        parsed = parse_tag_text(tag_text)
        if parsed:
            kind, value = parsed
            msg = f"This tag says \u201c{kind} {value}\u201d but is not linked to anything yet."
            if kind == "asset":
                existing = Asset.query.filter_by(asset_tag=value).first()
                extra["asset_tag"] = value
                if existing:
                    extra["asset_id"] = existing.id
        if actor.is_admin:
            msg += " You can register it as new equipment."
        else:
            msg += " Please ask an administrator to register it."
        return ScanResult(False, "unknown", msg, uid, extra=extra)

    try:
        if asset.status == STATUS_CHECKED_OUT:
            if mode == MODE_OUT:
                holder = asset.holder.full_name if asset.holder else "someone"
                raise CheckoutError(
                    f"{asset.name} is already borrowed by {holder}. "
                    "To return it, switch to \u201cReturn only\u201d or \u201cAutomatic\u201d."
                )
            if (asset.holder_id != actor.id and not actor.is_admin
                    and not get_bool_setting("users_can_return_others")):
                raise CheckoutError(
                    f"{asset.name} is borrowed by {asset.holder.full_name}. "
                    "Only they or an administrator can return it."
                )
            borrower = asset.holder
            check_in(asset, actor)
            msg = f"{asset.name} ({asset.asset_tag}) has been returned. Thank you."
            if borrower.id != actor.id:
                msg += f" Returned on behalf of {borrower.full_name}."
            return ScanResult(True, "checked_in", msg, uid, asset=asset, user=borrower)

        if asset.status == STATUS_AVAILABLE:
            if mode == MODE_IN:
                raise CheckoutError(
                    f"{asset.name} is not borrowed right now, so there is nothing to return."
                )
            check_out(asset, actor)
            msg = f"{asset.name} ({asset.asset_tag}) is now borrowed by {actor.full_name}."
            if asset.due_at:
                msg += f" Please return it by {format_dt(asset.due_at, '%A %b %d, %H:%M')}."
            return ScanResult(True, "checked_out", msg, uid, asset=asset, user=actor)

        raise CheckoutError(
            f"{asset.name} is marked \u201c{status_label(asset.status)}\u201d and cannot be "
            "borrowed. Please tell an administrator."
        )
    except CheckoutError as exc:
        return ScanResult(False, "error", str(exc), uid, asset=asset)
