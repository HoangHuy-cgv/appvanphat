import { useState, type ReactNode } from "react";

import {
  formatGroupedInput,
  InlineField,
  parseGroupedInput,
} from "../../../platform/public.ts";
import type { PartnerRow } from "../../model/partner.ts";
import {
  CLOSURES,
  COLOURS,
  FEATURES,
  HANDLE_TYPES,
  PRINT_TYPES,
  PRODUCT_GROUPS,
  POUCH_STYLES,
  SEAL_TYPES,
  SIZE_CLASSES,
  type ProductRow,
} from "../../model/product.ts";
import {
  CLOSURE_LABEL,
  COLOUR_LABEL,
  FEATURE_LABEL,
  HANDLE_TYPE_LABEL,
  LABEL,
  PRINT_TYPE_LABEL,
  PRODUCT_GROUP_LABEL,
  POUCH_STYLE_LABEL,
  SEAL_TYPE_LABEL,
  SIZE_CLASS_LABEL,
  TERM,
} from "../labels.ts";

function ProductNameField({
  scope,
  product,
}: {
  scope: string;
  product: ProductRow | null;
}) {
  return (
    <>
      <label className="inline-row" htmlFor={`${scope}-name`}>
        <span className="inline-row__label">{TERM.product_name}</span>
        <InlineField>
          <input
            className="inline-field__input"
            id={`${scope}-name`}
            name="name"
            aria-label={TERM.product_name}
            defaultValue={product?.name ?? ""}
            placeholder={`${TERM.product_name}...`}
            required
            maxLength={200}
            data-testid={`${scope}-name`}
          />
        </InlineField>
      </label>
      <label className="inline-row" htmlFor={`${scope}-full-name`}>
        <span className="inline-row__label">{TERM.product_full_name}</span>
        <InlineField>
          <input
            className="inline-field__input"
            id={`${scope}-full-name`}
            name="fullName"
            aria-label={TERM.product_full_name}
            defaultValue={product?.fullName ?? ""}
            placeholder={`${TERM.product_full_name}...`}
            required
            maxLength={200}
            data-testid={`${scope}-full-name`}
          />
        </InlineField>
      </label>
    </>
  );
}

function FieldSelect({
  testId,
  label,
  name,
  value,
  children,
}: {
  testId: string;
  label: string;
  name: string;
  value: string;
  children: ReactNode;
}) {
  return (
    <label className="inline-row" htmlFor={testId}>
      <span className="inline-row__label">{label}</span>
      <InlineField>
        <select
          className="inline-field__select"
          id={testId}
          name={name}
          aria-label={label}
          defaultValue={value}
          data-testid={testId}
        >
          {children}
        </select>
      </InlineField>
    </label>
  );
}

function SizeNumber({
  scope,
  field,
  label,
  name,
  unit,
  value,
  grouped = false,
  asRow = false,
}: {
  scope: string;
  field: string;
  label: string;
  name: string;
  unit: string;
  value: string | number;
  grouped?: boolean;
  asRow?: boolean;
}) {
  const [raw, setRaw] = useState(value === "" ? "" : String(value));
  const inputId = `${scope}-${field}`;
  const inputNode = !grouped ? (
    <InlineField prefix={asRow ? undefined : label} suffix={unit}>
      <input
        className={asRow ? "inline-field__input" : "inline-field__input num"}
        type="number"
        id={asRow ? inputId : undefined}
        name={name}
        aria-label={label}
        placeholder="0"
        defaultValue={value}
        data-testid={inputId}
      />
    </InlineField>
  ) : (
    <InlineField prefix={asRow ? undefined : label} suffix={unit}>
      <input type="hidden" name={name} value={raw} />
      <input
        className={asRow ? "inline-field__input" : "inline-field__input num"}
        type="text"
        inputMode="numeric"
        id={asRow ? inputId : undefined}
        aria-label={label}
        placeholder="0"
        value={formatGroupedInput(raw, false)}
        onChange={(event) =>
          setRaw(parseGroupedInput(event.target.value, false))
        }
        data-testid={inputId}
      />
    </InlineField>
  );

  if (!asRow) return inputNode;
  return (
    <div className="inline-row">
      <label className="inline-row__label" htmlFor={inputId}>
        {label}
      </label>
      {inputNode}
    </div>
  );
}

type SelectOption = { value: string; label: string };

const SPEC_SELECTS: {
  field: string;
  label: string;
  name: string;
  value: (product: ProductRow | null) => string;
  options: SelectOption[];
}[] = [
  {
    field: "product-group",
    label: TERM.product_group,
    name: "productGroup",
    value: (product) => product?.productGroup ?? "",
    options: PRODUCT_GROUPS.map((group) => ({
      value: group,
      label: PRODUCT_GROUP_LABEL[group],
    })),
  },
  {
    field: "print-type",
    label: TERM.print_type,
    name: "printType",
    value: (product) => product?.printType ?? "",
    options: PRINT_TYPES.map((printType) => ({
      value: printType,
      label: PRINT_TYPE_LABEL[printType],
    })),
  },
  {
    field: "pouch-style",
    label: TERM.pouch_style,
    name: "pouchStyle",
    value: (product) => product?.pouchStyle ?? "",
    options: POUCH_STYLES.map((style) => ({
      value: style,
      label: POUCH_STYLE_LABEL[style],
    })),
  },
  {
    field: "seal-type",
    label: TERM.seal_type,
    name: "sealType",
    value: (product) => product?.sealType ?? "",
    options: SEAL_TYPES.map((sealType) => ({
      value: sealType,
      label: SEAL_TYPE_LABEL[sealType],
    })),
  },
  {
    field: "closure",
    label: TERM.closure,
    name: "closure",
    value: (product) => product?.closure ?? "",
    options: CLOSURES.map((closure) => ({
      value: closure,
      label: CLOSURE_LABEL[closure],
    })),
  },
  {
    field: "handle-type",
    label: TERM.handle_type,
    name: "handleType",
    value: (product) => product?.handleType ?? "none",
    options: HANDLE_TYPES.map((handleType) => ({
      value: handleType,
      label: HANDLE_TYPE_LABEL[handleType],
    })),
  },
];

function ProductSpecFields({
  scope,
  product,
}: {
  scope: string;
  product: ProductRow | null;
}) {
  return (
    <div className="inline-form">
      {SPEC_SELECTS.map((field) => (
        <FieldSelect
          key={field.field}
          testId={`${scope}-${field.field}`}
          label={field.label}
          name={field.name}
          value={field.value(product)}
        >
          {field.field === "handle-type" ? null : (
            <option value="">{field.label}…</option>
          )}
          {field.options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </FieldSelect>
      ))}
    </div>
  );
}

function ProductFeatureFields({
  scope,
  product,
}: {
  scope: string;
  product: ProductRow | null;
}) {
  return (
    <div
      className="catalog-chip-row"
      role="group"
      aria-label={TERM.features}
      data-testid={`${scope}-features`}
    >
      {FEATURES.map((feature) => (
        <label className="option-btn" key={feature}>
          <input
            type="checkbox"
            className="catalog-chip__input"
            name="features"
            value={feature}
            defaultChecked={product?.features.includes(feature) ?? false}
            data-testid={`${scope}-feature-${feature}`}
          />
          {FEATURE_LABEL[feature]}
        </label>
      ))}
    </div>
  );
}

const SIZE_NUMBERS: {
  field: string;
  label: string;
  name: string;
  unit: string;
  value: (product: ProductRow | null) => number | "";
}[] = [
  {
    field: "length",
    label: TERM.length,
    name: "lengthMm",
    unit: "mm",
    value: (product) => product?.lengthMm ?? "",
  },
  {
    field: "width",
    label: TERM.width,
    name: "widthMm",
    unit: "mm",
    value: (product) => product?.widthMm ?? "",
  },
  {
    field: "thickness",
    label: TERM.thickness,
    name: "thicknessMic",
    unit: "mic",
    value: (product) => product?.thicknessMic ?? "",
  },
  {
    field: "bottom-gusset",
    label: TERM.bottom_gusset,
    name: "bottomGussetMm",
    unit: "mm",
    value: (product) => product?.bottomGussetMm ?? "",
  },
  {
    field: "side-gusset",
    label: TERM.side_gusset,
    name: "sideGussetMm",
    unit: "mm",
    value: (product) => product?.sideGussetMm ?? "",
  },
  {
    field: "cut-pitch",
    label: TERM.cut_pitch,
    name: "cutPitchMm",
    unit: "mm",
    value: (product) => product?.cutPitchMm ?? "",
  },
  {
    field: "web-width",
    label: TERM.web_width,
    name: "webWidthMm",
    unit: "mm",
    value: (product) => product?.webWidthMm ?? "",
  },
  {
    field: "finished-width",
    label: TERM.finished_width,
    name: "finishedWidthMm",
    unit: "mm",
    value: (product) => product?.finishedWidthMm ?? "",
  },
];

function ProductSizeFields({
  scope,
  product,
}: {
  scope: string;
  product: ProductRow | null;
}) {
  return (
    <>
      <div className="catalog-grid-2">
        {SIZE_NUMBERS.map((field) => (
          <SizeNumber
            key={field.field}
            scope={scope}
            field={field.field}
            label={field.label}
            name={field.name}
            unit={field.unit}
            value={field.value(product)}
          />
        ))}
      </div>
      <div className="inline-form">
        <FieldSelect
          testId={`${scope}-size-class`}
          label={TERM.size_class}
          name="sizeClass"
          value={product?.sizeClass ?? ""}
        >
          <option value="">{TERM.size_class}…</option>
          {SIZE_CLASSES.map((sizeClass) => (
            <option key={sizeClass} value={sizeClass}>
              {SIZE_CLASS_LABEL[sizeClass]}
            </option>
          ))}
        </FieldSelect>
        <FieldSelect
          testId={`${scope}-colour`}
          label={TERM.colour}
          name="colour"
          value={product?.colour ?? ""}
        >
          <option value="">{TERM.colour}…</option>
          {COLOURS.map((colour) => (
            <option key={colour} value={colour}>
              {COLOUR_LABEL[colour]}
            </option>
          ))}
        </FieldSelect>
        <SizeNumber
          scope={scope}
          field="selling-price"
          label={TERM.selling_price}
          name="sellingPrice"
          unit="đ"
          value={product?.sellingPrice ?? ""}
          grouped
          asRow
        />
      </div>
    </>
  );
}

function ProductFixedIdentity({
  product,
  partners,
}: {
  product: ProductRow;
  partners: readonly PartnerRow[];
}) {
  const owner = product.customerId
    ? partners.find((entry) => entry.id === product.customerId)
    : undefined;
  return (
    <dl
      className="catalog-fixed-grid"
      data-testid="edit-product-fixed-structure"
    >
      <div className="catalog-fixed-item">
        <dt>{TERM.product_group}</dt>
        <dd>{PRODUCT_GROUP_LABEL[product.productGroup]}</dd>
      </div>
      <div className="catalog-fixed-item">
        <dt>{TERM.print_type}</dt>
        <dd>{PRINT_TYPE_LABEL[product.printType]}</dd>
      </div>
      <div className="catalog-fixed-item">
        <dt>{TERM.pouch_style}</dt>
        <dd>
          {product.pouchStyle ? POUCH_STYLE_LABEL[product.pouchStyle] : "—"}
        </dd>
      </div>
      <div className="catalog-fixed-item">
        <dt>{TERM.seal_type}</dt>
        <dd>{product.sealType ? SEAL_TYPE_LABEL[product.sealType] : "—"}</dd>
      </div>
      <div className="catalog-fixed-item">
        <dt>{TERM.closure}</dt>
        <dd>{product.closure ? CLOSURE_LABEL[product.closure] : "—"}</dd>
      </div>
      <div className="catalog-fixed-item">
        <dt>{TERM.handle_type}</dt>
        <dd>{HANDLE_TYPE_LABEL[product.handleType]}</dd>
      </div>
      {product.customerId ? (
        <div className="catalog-fixed-item">
          <dt>{TERM.features}</dt>
          <dd>
            {product.features.length > 0
              ? product.features
                  .map((feature) => FEATURE_LABEL[feature])
                  .join(", ")
              : "—"}
          </dd>
        </div>
      ) : null}
      {product.customerId ? (
        <div className="catalog-fixed-item">
          <dt>{LABEL.customer}</dt>
          <dd>{owner ? owner.name : product.customerId}</dd>
        </div>
      ) : product.features.length > 0 ? (
        <div className="catalog-fixed-item catalog-spec-item--full">
          <dt>{TERM.features}</dt>
          <dd>
            {product.features
              .map((feature) => FEATURE_LABEL[feature])
              .join(", ")}
          </dd>
        </div>
      ) : null}
    </dl>
  );
}

export function ProductFields({
  scope,
  product,
  partners = [],
}: {
  scope: string;
  product: ProductRow | null;
  partners?: readonly PartnerRow[];
}) {
  const customers = partners.filter(
    (entry) => entry.status === "active" && entry.customer !== null,
  );
  return (
    <>
      <ProductNameField scope={scope} product={product} />
      {product !== null ? (
        <ProductFixedIdentity product={product} partners={partners} />
      ) : (
        <>
          {customers.length > 0 ? (
            <FieldSelect
              testId={`${scope}-customer`}
              label={LABEL.customer}
              name="customerId"
              value=""
            >
              <option value="">Khách hàng (chung)…</option>
              {customers.map((customer) => (
                <option key={customer.id} value={customer.id}>
                  {customer.name}
                </option>
              ))}
            </FieldSelect>
          ) : null}
          <ProductSpecFields scope={scope} product={null} />
          <ProductFeatureFields scope={scope} product={null} />
        </>
      )}
      <ProductSizeFields scope={scope} product={product} />
    </>
  );
}
