import { useState } from "react";
import { Form } from "react-router";

import {
  MATERIAL_GROUPS,
  MATERIAL_UNITS,
  NAME_LIMIT,
  PLY_VALUES,
  SPEC_LIMIT,
  type MaterialGroup,
  type MaterialRow,
} from "../../model/material.ts";
import {
  DrawerFooter,
  formatGroupedInput,
  InlineField,
  isOneOf,
  parseGroupedInput,
} from "../../../platform/public.ts";
import { labelFor } from "../../../../labels/index.ts";
import {
  MATERIAL_GROUP_LABEL,
  MATERIAL_UNIT_LABEL,
  TERM,
  materialKindLabel,
  materialKindOptions,
} from "../labels.ts";

function MaterialAttrNumber({
  scope,
  field,
  name,
  label,
  value,
}: {
  scope: string;
  field: string;
  name: string;
  label: string;
  value: number | null;
}) {
  const [raw, setRaw] = useState(value === null ? "" : String(value));
  return (
    <div className="inline-row">
      <label className="inline-row__label" htmlFor={`${scope}-${field}`}>
        {label}
      </label>
      <InlineField>
        <input type="hidden" name={name} value={raw} />
        <input
          className="inline-field__input num"
          type="text"
          inputMode="numeric"
          id={`${scope}-${field}`}
          aria-label={label}
          placeholder="0"
          value={formatGroupedInput(raw, false)}
          onChange={(event) =>
            setRaw(parseGroupedInput(event.target.value, false))
          }
          data-testid={`${scope}-${field}`}
        />
      </InlineField>
    </div>
  );
}

export function MaterialViewDrawer({
  material,
  canEdit,
  onEdit,
}: {
  material: MaterialRow;
  canEdit: boolean;
  onEdit: () => void;
}) {
  const kindDisplay = materialKindLabel(material.group, material.kind);
  const hasTier1 =
    material.spec !== null ||
    material.widthMm !== null ||
    material.thicknessMic !== null ||
    material.sizeMm !== null ||
    material.lengthMm !== null ||
    material.heightMm !== null ||
    material.ply !== null ||
    material.colour !== null ||
    material.packKg !== null ||
    material.mixNote !== null;

  return (
    <div className="drawer-view">
      <div className="drawer-view__body">
        <div className="catalog-spec-tiers">
          {hasTier1 ? (
            <dl className="catalog-spec-grid">
              {material.spec !== null ? (
                <>
                  <dt>{TERM.material_spec}</dt>
                  <dd>{material.spec}</dd>
                </>
              ) : null}
              {material.widthMm !== null ? (
                <>
                  <dt>{TERM.material_width_mm}</dt>
                  <dd className="num">{material.widthMm}</dd>
                </>
              ) : null}
              {material.thicknessMic !== null ? (
                <>
                  <dt>{TERM.material_thickness_mic}</dt>
                  <dd className="num">{material.thicknessMic}</dd>
                </>
              ) : null}
              {material.sizeMm !== null ? (
                <>
                  <dt>{TERM.size_mm}</dt>
                  <dd className="num">{material.sizeMm}</dd>
                </>
              ) : null}
              {material.lengthMm !== null ? (
                <>
                  <dt>{TERM.material_length_mm}</dt>
                  <dd className="num">{material.lengthMm}</dd>
                </>
              ) : null}
              {material.heightMm !== null ? (
                <>
                  <dt>{TERM.material_height_mm}</dt>
                  <dd className="num">{material.heightMm}</dd>
                </>
              ) : null}
              {material.ply !== null ? (
                <>
                  <dt>{TERM.ply}</dt>
                  <dd className="num">{material.ply}</dd>
                </>
              ) : null}
              {material.colour !== null ? (
                <>
                  <dt>{TERM.material_colour}</dt>
                  <dd>{material.colour}</dd>
                </>
              ) : null}
              {material.packKg !== null ? (
                <>
                  <dt>{TERM.pack_kg}</dt>
                  <dd className="num">
                    {formatGroupedInput(String(material.packKg), false)}
                  </dd>
                </>
              ) : null}
              {material.mixNote !== null ? (
                <>
                  <dt>{TERM.mix_note}</dt>
                  <dd>{material.mixNote}</dd>
                </>
              ) : null}
            </dl>
          ) : null}

          {hasTier1 ? <hr className="catalog-spec-divider" /> : null}

          <dl className="catalog-spec-grid">
            <dt>{TERM.material_group}</dt>
            <dd>{MATERIAL_GROUP_LABEL[material.group]}</dd>
            {kindDisplay !== null ? (
              <>
                <dt>{TERM.material_kind}</dt>
                <dd>{kindDisplay}</dd>
              </>
            ) : null}
            <dt>{TERM.material_unit}</dt>
            <dd>
              {material.unit === null
                ? "—"
                : MATERIAL_UNIT_LABEL[material.unit]}
            </dd>
          </dl>
        </div>
      </div>

      {canEdit ? (
        <div className="drawer-footer">
          <button
            type="button"
            className="button button--primary"
            onClick={onEdit}
          >
            Sửa
          </button>
        </div>
      ) : null}
    </div>
  );
}

function MaterialKindRow({
  scope,
  kindOptions,
  defaultValue,
}: {
  scope: string;
  kindOptions: ReturnType<typeof materialKindOptions>;
  defaultValue: string;
}) {
  return (
    <label className="inline-row" htmlFor={`${scope}-kind`}>
      <span className="inline-row__label">{TERM.material_kind}</span>
      <InlineField>
        <select
          className="inline-field__select"
          id={`${scope}-kind`}
          name="kind"
          aria-label={TERM.material_kind}
          defaultValue={defaultValue}
          data-testid={`${scope}-kind`}
        >
          <option value="">{TERM.material_kind}…</option>
          {kindOptions.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </InlineField>
    </label>
  );
}

function MaterialGroupFields({
  scope,
  group,
  material,
}: {
  scope: string;
  group: MaterialGroup | null;
  material: MaterialRow | null;
}) {
  const sameGroup = material !== null && material.group === group;
  const kindOptions = materialKindOptions(group);
  const defaultKind = sameGroup ? (material.kind ?? "") : "";
  if (group === "film") {
    return (
      <>
        <MaterialAttrNumber
          scope={scope}
          field="width-mm"
          name="widthMm"
          label={TERM.material_width_mm}
          value={sameGroup ? material.widthMm : null}
        />
        <MaterialAttrNumber
          scope={scope}
          field="thickness-mic"
          name="thicknessMic"
          label={TERM.material_thickness_mic}
          value={sameGroup ? material.thicknessMic : null}
        />
      </>
    );
  }
  if (group === "chemical") {
    return (
      <>
        <MaterialKindRow
          scope={scope}
          kindOptions={kindOptions}
          defaultValue={defaultKind}
        />
        <MaterialAttrNumber
          scope={scope}
          field="pack-kg"
          name="packKg"
          label={TERM.pack_kg}
          value={sameGroup ? material.packKg : null}
        />
        <label className="inline-row" htmlFor={`${scope}-mix-note`}>
          <span className="inline-row__label">{TERM.mix_note}</span>
          <InlineField>
            <input
              className="inline-field__input"
              id={`${scope}-mix-note`}
              name="mixNote"
              aria-label={TERM.mix_note}
              defaultValue={sameGroup ? (material.mixNote ?? "") : ""}
              placeholder={`${TERM.mix_note}...`}
              maxLength={SPEC_LIMIT}
              data-testid={`${scope}-mix-note`}
            />
          </InlineField>
        </label>
      </>
    );
  }
  if (group === "accessory") {
    return (
      <>
        <MaterialKindRow
          scope={scope}
          kindOptions={kindOptions}
          defaultValue={defaultKind}
        />
        <MaterialAttrNumber
          scope={scope}
          field="size-mm"
          name="sizeMm"
          label={TERM.size_mm}
          value={sameGroup ? material.sizeMm : null}
        />
        <label className="inline-row" htmlFor={`${scope}-colour`}>
          <span className="inline-row__label">{TERM.material_colour}</span>
          <InlineField>
            <input
              className="inline-field__input"
              id={`${scope}-colour`}
              name="colour"
              aria-label={TERM.material_colour}
              defaultValue={sameGroup ? (material.colour ?? "") : ""}
              placeholder={`${TERM.material_colour}...`}
              maxLength={SPEC_LIMIT}
              data-testid={`${scope}-colour`}
            />
          </InlineField>
        </label>
      </>
    );
  }
  if (group === "packaging") {
    return (
      <>
        <MaterialKindRow
          scope={scope}
          kindOptions={kindOptions}
          defaultValue={defaultKind}
        />
        <label className="inline-row" htmlFor={`${scope}-ply`}>
          <span className="inline-row__label">{TERM.ply}</span>
          <InlineField>
            <select
              className="inline-field__select"
              id={`${scope}-ply`}
              name="ply"
              aria-label={TERM.ply}
              defaultValue={
                sameGroup && material.ply !== null ? String(material.ply) : ""
              }
              data-testid={`${scope}-ply`}
            >
              <option value="">{TERM.ply}…</option>
              {PLY_VALUES.map((ply) => (
                <option key={ply} value={String(ply)}>
                  {`${ply} ${TERM.ply.toLowerCase()}`}
                </option>
              ))}
            </select>
          </InlineField>
        </label>
        <MaterialAttrNumber
          scope={scope}
          field="length-mm"
          name="lengthMm"
          label={TERM.material_length_mm}
          value={sameGroup ? material.lengthMm : null}
        />
        <MaterialAttrNumber
          scope={scope}
          field="width-mm"
          name="widthMm"
          label={TERM.material_width_mm}
          value={sameGroup ? material.widthMm : null}
        />
        <MaterialAttrNumber
          scope={scope}
          field="height-mm"
          name="heightMm"
          label={TERM.material_height_mm}
          value={sameGroup ? material.heightMm : null}
        />
      </>
    );
  }
  if (group === "scrap") {
    return (
      <MaterialKindRow
        scope={scope}
        kindOptions={kindOptions}
        defaultValue={defaultKind}
      />
    );
  }
  return null;
}

export function MaterialForm({
  scope,
  intent,
  material,
  onCancel,
}: {
  scope: string;
  intent: "create_material" | "update_material";
  material: MaterialRow | null;
  onCancel?: () => void;
}) {
  const creating = material === null;
  const [group, setGroup] = useState<MaterialGroup | null>(
    creating ? null : material.group,
  );

  return (
    <Form method="post" className="partner-drawer-form" data-testid={scope}>
      <input type="hidden" name="intent" value={intent} />
      {creating ? null : <input type="hidden" name="id" value={material.id} />}
      {creating ? null : (
        <input type="hidden" name="updatedAt" value={material.updatedAt} />
      )}

      <div className="drawer-form__body">
        <div className="inline-form">
          <label className="inline-row" htmlFor={`${scope}-name`}>
            <span className="inline-row__label">
              {labelFor("field", "material_name")}
            </span>
            <InlineField>
              <input
                className="inline-field__input"
                name="name"
                id={`${scope}-name`}
                aria-label={labelFor("field", "material_name")}
                defaultValue={creating ? "" : material.name}
                placeholder={`${labelFor("field", "material_name")}...`}
                required
                maxLength={NAME_LIMIT}
                data-testid={`${scope}-name`}
              />
            </InlineField>
          </label>

          <label className="inline-row" htmlFor={`${scope}-full-name`}>
            <span className="inline-row__label">{TERM.material_full_name}</span>
            <InlineField>
              <input
                className="inline-field__input"
                name="fullName"
                id={`${scope}-full-name`}
                aria-label={TERM.material_full_name}
                defaultValue={creating ? "" : (material.fullName ?? "")}
                placeholder={`${TERM.material_full_name}...`}
                required
                maxLength={NAME_LIMIT}
                data-testid={`${scope}-full-name`}
              />
            </InlineField>
          </label>

          <label className="inline-row" htmlFor={`${scope}-group`}>
            <span className="inline-row__label">{TERM.material_group}</span>
            <InlineField>
              <select
                className="inline-field__select"
                id={`${scope}-group`}
                name="group"
                value={group ?? ""}
                onChange={(event) => {
                  const next = event.target.value;
                  setGroup(isOneOf(MATERIAL_GROUPS, next) ? next : null);
                }}
                required
                aria-label={TERM.material_group}
                data-testid={`${scope}-group`}
              >
                <option value="" disabled>
                  {TERM.material_group}…
                </option>
                {MATERIAL_GROUPS.map((code) => (
                  <option key={code} value={code}>
                    {MATERIAL_GROUP_LABEL[code]}
                  </option>
                ))}
              </select>
            </InlineField>
          </label>

          <label className="inline-row" htmlFor={`${scope}-unit`}>
            <span className="inline-row__label">{TERM.material_unit}</span>
            <InlineField>
              <select
                className="inline-field__select"
                id={`${scope}-unit`}
                name="unit"
                defaultValue={creating ? "" : (material.unit ?? "")}
                aria-label={TERM.material_unit}
                data-testid={`${scope}-unit`}
              >
                <option value="">{TERM.material_unit}…</option>
                {MATERIAL_UNITS.map((code) => (
                  <option key={code} value={code}>
                    {MATERIAL_UNIT_LABEL[code]}
                  </option>
                ))}
              </select>
            </InlineField>
          </label>

          <MaterialGroupFields
            key={group ?? "none"}
            scope={scope}
            group={group}
            material={material}
          />

          <label className="inline-row" htmlFor={`${scope}-spec`}>
            <span className="inline-row__label">{TERM.material_spec}</span>
            <InlineField>
              <input
                className="inline-field__input"
                name="spec"
                id={`${scope}-spec`}
                aria-label={TERM.material_spec}
                defaultValue={creating ? "" : (material.spec ?? "")}
                placeholder={`${TERM.material_spec}...`}
                maxLength={SPEC_LIMIT}
                data-testid={`${scope}-spec`}
              />
            </InlineField>
          </label>
        </div>
      </div>

      <DrawerFooter
        onCancel={onCancel}
        submitLabel={creating ? TERM.create_material : TERM.save}
        submitTestId={creating ? "create-material-submit" : "save-material"}
      />
    </Form>
  );
}
