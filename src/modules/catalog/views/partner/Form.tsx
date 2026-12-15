import { useState } from "react";
import { Form } from "react-router";

import {
  PAYMENT_MODES,
  SUPPLIER_KINDS,
  isPaymentMode,
  rolesOf,
  type PartnerRole,
  type PartnerRow,
  type PaymentMode,
  type SupplierKind,
} from "../../model/partner.ts";
import { labelFor } from "../../../../labels/index.ts";
import {
  DrawerFooter,
  InlineField,
  isOneOf,
} from "../../../platform/public.ts";
import { LABEL, PAYMENT_LABEL, SUPPLIER_KIND_LABEL, TERM } from "../labels.ts";

function PartnerIdentityFields({
  scope,
  partner,
}: {
  scope: string;
  partner: PartnerRow | null;
}) {
  return (
    <div className="inline-form">
      <label className="inline-row" htmlFor={`${scope}-name`}>
        <span className="inline-row__label">
          {labelFor("field", "partner_name")}
        </span>
        <InlineField>
          <input
            className="inline-field__input"
            id={`${scope}-name`}
            name="name"
            aria-label={labelFor("field", "partner_name")}
            defaultValue={partner?.name ?? ""}
            placeholder="Tên đối tác ngắn gọn (vd: An Nhiên)..."
            required
            maxLength={200}
            data-testid={`${scope}-name`}
          />
        </InlineField>
      </label>

      <label className="inline-row" htmlFor={`${scope}-full-name`}>
        <span className="inline-row__label">Tên pháp lý</span>
        <InlineField>
          <input
            className="inline-field__input"
            id={`${scope}-full-name`}
            name="fullName"
            aria-label="Tên pháp lý"
            defaultValue={partner?.fullName ?? ""}
            placeholder="Tên pháp lý (xuất hóa đơn)..."
            required
            maxLength={200}
            data-testid={`${scope}-full-name`}
          />
        </InlineField>
      </label>

      <label className="inline-row" htmlFor={`${scope}-tax-code`}>
        <span className="inline-row__label">
          {labelFor("field", "tax_code")}
        </span>
        <InlineField>
          <input
            className="inline-field__input"
            id={`${scope}-tax-code`}
            name="taxCode"
            aria-label={labelFor("field", "tax_code")}
            defaultValue={partner?.taxCode ?? ""}
            placeholder={`${labelFor("field", "tax_code")}...`}
            data-testid={`${scope}-tax-code`}
          />
        </InlineField>
      </label>

      <label className="inline-row" htmlFor={`${scope}-contact-name`}>
        <span className="inline-row__label">{TERM.contact_name}</span>
        <InlineField>
          <input
            className="inline-field__input"
            id={`${scope}-contact-name`}
            name="contactName"
            aria-label={TERM.contact_name}
            defaultValue={partner?.contactName ?? ""}
            placeholder={`${TERM.contact_name}...`}
            maxLength={200}
            data-testid={`${scope}-contact-name`}
          />
        </InlineField>
      </label>

      <label className="inline-row" htmlFor={`${scope}-contact-phone`}>
        <span className="inline-row__label">Điện thoại</span>
        <InlineField>
          <input
            className="inline-field__input"
            id={`${scope}-contact-phone`}
            name="contactPhone"
            aria-label={TERM.contact_phone}
            defaultValue={partner?.contactPhone ?? ""}
            placeholder={`${TERM.contact_phone}...`}
            maxLength={40}
            data-testid={`${scope}-contact-phone`}
          />
        </InlineField>
      </label>
    </div>
  );
}

function PartnerRolePicker({
  scope,
  roles,
  onToggle,
}: {
  scope: string;
  roles: PartnerRole[];
  onToggle: (role: PartnerRole) => void;
}) {
  return (
    <div className="catalog-chip-row" data-testid={`${scope}-roles`}>
      <label
        className={`option-btn ${roles.includes("customer") ? "option-btn--active" : ""}`}
        data-testid={`${scope}-btn-customer`}
      >
        <input
          type="checkbox"
          className="catalog-chip__input"
          name="roles"
          value="customer"
          checked={roles.includes("customer")}
          onChange={() => onToggle("customer")}
          data-testid={`${scope}-role-customer`}
        />
        {LABEL.customer}
      </label>
      <label
        className={`option-btn ${roles.includes("supplier") ? "option-btn--active" : ""}`}
        data-testid={`${scope}-btn-supplier`}
      >
        <input
          type="checkbox"
          className="catalog-chip__input"
          name="roles"
          value="supplier"
          checked={roles.includes("supplier")}
          onChange={() => onToggle("supplier")}
          data-testid={`${scope}-role-supplier`}
        />
        {LABEL.supplier}
      </label>
    </div>
  );
}

function LockedCredit() {
  return (
    <>
      <input type="hidden" name="paymentMode" value="credit" />
      <label className="inline-row">
        <span className="inline-row__label">Điều khoản</span>
        <InlineField>
          <input
            type="text"
            className="inline-field__input"
            aria-label="Điều khoản thanh toán"
            value={PAYMENT_LABEL.credit}
            readOnly
            disabled
          />
        </InlineField>
      </label>
    </>
  );
}

function PaymentModeSelect({
  id,
  name,
  testId,
  ariaLabel,
  value,
  onChange,
}: {
  id: string;
  name: string;
  testId: string;
  ariaLabel: string;
  value: PaymentMode;
  onChange: (mode: PaymentMode) => void;
}) {
  return (
    <label className="inline-row" htmlFor={id}>
      <span className="inline-row__label">Điều khoản</span>
      <InlineField>
        <select
          id={id}
          name={name}
          aria-label={ariaLabel}
          className="inline-field__select"
          value={value}
          onChange={(event) => {
            const next = event.target.value;
            if (isPaymentMode(next)) onChange(next);
          }}
          data-testid={testId}
        >
          {PAYMENT_MODES.map((mode) => (
            <option key={mode} value={mode}>
              {PAYMENT_LABEL[mode]}
            </option>
          ))}
        </select>
      </InlineField>
    </label>
  );
}

function PartnerCustomerFields({
  scope,
  salespersonId,
  salespeople,
  brands,
  shippingAddress,
  isSales,
}: {
  scope: string;
  salespersonId: string;
  salespeople: { id: string; name: string }[];
  brands: string[];
  shippingAddress: string;
  isSales: boolean;
}) {
  return (
    <div data-role="customer" className="inline-form">
      {isSales && salespeople[0] ? (
        <>
          <input
            type="hidden"
            name="salespersonId"
            value={salespersonId || salespeople[0].id}
          />
          <label className="inline-row" htmlFor={`${scope}-salesperson`}>
            <span className="inline-row__label">Phụ trách</span>
            <InlineField>
              <input
                id={`${scope}-salesperson`}
                type="text"
                className="inline-field__input"
                aria-label="Phụ trách"
                value={salespeople[0].name}
                readOnly
                disabled
                data-testid={`${scope}-salesperson`}
              />
            </InlineField>
          </label>
        </>
      ) : (
        <label className="inline-row" htmlFor={`${scope}-salesperson`}>
          <span className="inline-row__label">Phụ trách</span>
          <InlineField>
            <select
              className="inline-field__select"
              id={`${scope}-salesperson`}
              name="salespersonId"
              defaultValue={salespersonId}
              aria-label="Phụ trách"
              data-testid={`${scope}-salesperson`}
            >
              <option value="">Phụ trách…</option>
              {salespeople.map((person) => (
                <option key={person.id} value={person.id}>
                  {person.name}
                </option>
              ))}
            </select>
          </InlineField>
        </label>
      )}

      <label className="inline-row" htmlFor={`${scope}-brands`}>
        <span className="inline-row__label">Thương hiệu</span>
        <InlineField>
          <input
            id={`${scope}-brands`}
            name="brands"
            aria-label="Thương hiệu gợi ý"
            className="inline-field__input"
            defaultValue={brands.join(", ")}
            placeholder="Thương hiệu gợi ý (cách nhau dấu phẩy)..."
            data-testid={`${scope}-brands`}
          />
        </InlineField>
      </label>

      <label className="inline-row" htmlFor={`${scope}-shipping-address`}>
        <span className="inline-row__label">Địa chỉ giao</span>
        <InlineField>
          <input
            className="inline-field__input"
            id={`${scope}-shipping-address`}
            name="shippingAddress"
            aria-label={TERM.shipping_address}
            defaultValue={shippingAddress}
            placeholder={`${TERM.shipping_address}...`}
            maxLength={400}
            data-testid={`${scope}-shipping-address`}
          />
        </InlineField>
      </label>
    </div>
  );
}

function PartnerSupplierFields({
  scope,
  kind,
  locked,
  onChange,
}: {
  scope: string;
  kind: SupplierKind;
  locked: boolean;
  onChange: (kind: SupplierKind) => void;
}) {
  return (
    <div data-role="supplier" className="inline-form">
      <label className="inline-row" htmlFor={`${scope}-supplier-kind`}>
        <span className="inline-row__label">
          {labelFor("field", "partner_kind")}
        </span>
        <InlineField>
          {locked ? (
            <input type="hidden" name="supplierKind" value={kind} />
          ) : null}
          <select
            id={`${scope}-supplier-kind`}
            name="supplierKind"
            aria-label={labelFor("field", "partner_kind")}
            className="inline-field__select"
            value={kind}
            onChange={(event) => {
              const next = event.target.value;
              if (isOneOf(SUPPLIER_KINDS, next)) onChange(next);
            }}
            disabled={locked}
            data-testid={`${scope}-supplier-kind`}
          >
            {locked ? (
              <option value={kind}>{SUPPLIER_KIND_LABEL[kind]}</option>
            ) : (
              (["printed_film", "material"] as const).map((option) => (
                <option key={option} value={option}>
                  {SUPPLIER_KIND_LABEL[option]}
                </option>
              ))
            )}
          </select>
        </InlineField>
      </label>
    </div>
  );
}

export function PartnerForm({
  scope,
  intent,
  partner,
  salespeople,
  canEditCustomer = true,
  canEditSupplier = true,
  isSales = false,
  onCancel,
}: {
  scope: string;
  intent: "create_partner" | "update_partner";
  partner: PartnerRow | null;
  salespeople: { id: string; name: string }[];
  canEditCustomer?: boolean;
  canEditSupplier?: boolean;
  isSales?: boolean;
  onCancel?: () => void;
}) {
  const [roles, setRoles] = useState<PartnerRole[]>(() => {
    if (partner !== null) {
      const existing = rolesOf(partner);
      if (isSales) return existing.filter((r) => r === "customer");
      return existing;
    }
    return isSales ? ["customer"] : [];
  });
  const [paymentMode, setPaymentMode] = useState<PaymentMode>(
    partner?.paymentMode ?? "prepaid",
  );

  const creating = partner === null;
  const [supplierKind, setSupplierKind] = useState<SupplierKind>(
    partner?.supplier?.kind ?? "material",
  );
  const kindLocked = supplierKind === "silk";
  const lockedCredit = roles.includes("supplier") && kindLocked;

  const toggleRole = (role: PartnerRole) => {
    setRoles((current) =>
      current.includes(role)
        ? current.filter((item) => item !== role)
        : [...current, role],
    );
  };

  return (
    <Form method="post" className="partner-drawer-form" data-testid={scope}>
      <input type="hidden" name="intent" value={intent} />
      {partner === null ? null : (
        <input type="hidden" name="id" value={partner.id} />
      )}
      {partner === null ? null : (
        <input type="hidden" name="updatedAt" value={partner.updatedAt} />
      )}
      <div className="drawer-form__body">
        <PartnerIdentityFields scope={scope} partner={partner} />
        {isSales ? (
          <input type="hidden" name="roles" value="customer" />
        ) : (
          <PartnerRolePicker
            scope={scope}
            roles={roles}
            onToggle={toggleRole}
          />
        )}

        {roles.length > 0 ? (
          lockedCredit ? (
            <LockedCredit />
          ) : (
            <PaymentModeSelect
              id={`${scope}-payment-mode`}
              name="paymentMode"
              testId={`${scope}-payment-mode`}
              ariaLabel="Điều khoản thanh toán"
              value={paymentMode}
              onChange={setPaymentMode}
            />
          )
        ) : null}

        {roles.includes("customer") &&
        (canEditCustomer || partner?.customer !== null) ? (
          <PartnerCustomerFields
            scope={scope}
            salespersonId={partner?.customer?.salespersonId ?? ""}
            salespeople={salespeople}
            brands={partner?.brands ?? []}
            shippingAddress={partner?.shippingAddress ?? ""}
            isSales={isSales}
          />
        ) : null}

        {!isSales &&
        roles.includes("supplier") &&
        (canEditSupplier || partner?.supplier !== null) ? (
          <PartnerSupplierFields
            scope={scope}
            kind={supplierKind}
            locked={kindLocked}
            onChange={setSupplierKind}
          />
        ) : null}
      </div>

      <DrawerFooter
        onCancel={onCancel}
        submitLabel={creating ? "Thêm" : TERM.save}
        submitTestId={creating ? "create-partner-submit" : "save-partner"}
      />
    </Form>
  );
}
