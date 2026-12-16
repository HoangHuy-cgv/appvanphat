import type { RefObject } from "react";

import { type MaterialRow } from "../../model/material.ts";
import { labelFor } from "../../../../labels/index.ts";
import { CatalogTable } from "../../../platform/public.ts";
import { MATERIAL_GROUP_LABEL, MATERIAL_UNIT_LABEL } from "../labels.ts";

export function MaterialTable({
  materials,
  total,
  wrapRef,
  padY,
  onSelect,
}: {
  materials: MaterialRow[];
  total: number;
  wrapRef: RefObject<HTMLDivElement | null>;
  padY: number;
  onSelect: (material: MaterialRow) => void;
}) {
  return (
    <CatalogTable
      testId="material-list"
      wrapRef={wrapRef}
      padY={padY}
      total={total}
      label="Danh sách vật tư"
      headers={[
        <th scope="col" key="material-name">
          {labelFor("field", "material_name")}
        </th>,
        <th scope="col" key="material-group">
          {labelFor("field", "material_group")}
        </th>,
        <th scope="col" key="material-spec">
          {labelFor("field", "material_spec")}
        </th>,
        <th scope="col" key="unit">
          {labelFor("field", "unit")}
        </th>,
      ]}
      colgroup={
        <colgroup>
          <col style={{ width: "36%" }} />
          <col style={{ width: "22%" }} />
          <col style={{ width: "28%" }} />
          <col style={{ width: "14%" }} />
        </colgroup>
      }
    >
      {materials.map((material) => (
        <tr
          key={material.id}
          className="catalog-table__row"
          data-testid="material-row"
          data-material-code={material.code}
          data-material-id={material.id}
          data-item-id={material.id}
          onClick={() => onSelect(material)}
        >
          <td title={material.name}>
            <span className="cell-primary">{material.name}</span>
          </td>
          <td>{MATERIAL_GROUP_LABEL[material.group]}</td>
          <td title={material.spec ?? undefined}>
            {material.spec ?? <span className="cell-faint">—</span>}
          </td>
          <td>
            {material.unit === null ? (
              <span className="cell-faint">—</span>
            ) : (
              MATERIAL_UNIT_LABEL[material.unit]
            )}
          </td>
        </tr>
      ))}
    </CatalogTable>
  );
}
