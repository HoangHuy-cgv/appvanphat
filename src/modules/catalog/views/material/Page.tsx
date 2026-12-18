import { useState } from "react";

import type { MaterialRow } from "../../model/material.ts";
import {
  Drawer,
  Pagination,
  matchesQuery,
  useTablePage,
} from "../../../platform/public.ts";
import { MaterialForm, MaterialViewDrawer } from "./Drawers.tsx";
import { MaterialTable } from "./Table.tsx";

export function filterMaterials(
  materials: MaterialRow[],
  query: string,
): MaterialRow[] {
  return materials.filter((material) =>
    matchesQuery(query, [
      material.name,
      material.fullName,
      material.code,
      material.spec,
    ]),
  );
}

function materialSnapshotKey(material: MaterialRow): string {
  return JSON.stringify([
    material.id,
    material.name,
    material.fullName,
    material.group,
    material.spec,
    material.unit,
    material.widthMm,
    material.thicknessMic,
    material.kind,
    material.packKg,
    material.mixNote,
    material.sizeMm,
    material.colour,
    material.lengthMm,
    material.heightMm,
    material.ply,
  ]);
}

export function MaterialPage({
  materials,
  query,
  canEdit,
}: {
  materials: MaterialRow[];
  query: string;
  canEdit: boolean;
}) {
  const [drawer, setDrawer] = useState<{
    mode: "view" | "edit";
    id: string;
  } | null>(null);
  const current =
    drawer === null
      ? null
      : (materials.find((entry) => entry.id === drawer.id) ?? null);
  const visible = filterMaterials(materials, query);
  const {
    wrapRef,
    padY,
    pageSize,
    safePage,
    pageCount,
    start,
    setPage,
    pageItems,
  } = useTablePage(visible.length, query);

  return (
    <>
      <section className="catalog-section" data-testid="material-section">
        <MaterialTable
          materials={visible.slice(start, start + pageSize)}
          total={visible.length}
          wrapRef={wrapRef}
          padY={padY}
          onSelect={(material) => setDrawer({ mode: "view", id: material.id })}
        />
        <Pagination
          safePage={safePage}
          pageCount={pageCount}
          pageItems={pageItems}
          onPageChange={setPage}
        />
      </section>

      <Drawer
        isOpen={current !== null}
        title={current === null ? "" : current.name}
        onClose={() => setDrawer(null)}
      >
        {current !== null && drawer?.mode === "edit" ? (
          <MaterialForm
            key={materialSnapshotKey(current)}
            scope="edit-material"
            intent="update_material"
            material={current}
            onCancel={() => setDrawer({ mode: "view", id: current.id })}
          />
        ) : current !== null && drawer?.mode === "view" ? (
          <MaterialViewDrawer
            material={current}
            canEdit={canEdit}
            onEdit={() => setDrawer({ mode: "edit", id: current.id })}
          />
        ) : null}
      </Drawer>
    </>
  );
}
