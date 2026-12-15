import {
  Children,
  Fragment,
  cloneElement,
  isValidElement,
  type CSSProperties,
  type ReactElement,
  type ReactNode,
  type RefObject,
} from "react";

import { labelFor } from "../../../labels/index.ts";

function labelText(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(labelText).join("");
  if (isValidElement<{ children?: ReactNode }>(node)) {
    return labelText(node.props.children);
  }
  return "";
}

function primaryColumnIndex(colgroup: ReactNode, columnCount: number): number {
  if (!isValidElement<{ children?: ReactNode }>(colgroup)) return 0;
  const cols = Children.toArray(colgroup.props.children).filter(
    (col): col is ReactElement<{ style?: CSSProperties }> =>
      isValidElement<{ style?: CSSProperties }>(col),
  );
  let best = 0;
  let bestWidth = -1;
  cols.forEach((col, index) => {
    const raw = col.props.style?.width;
    const width =
      typeof raw === "number"
        ? raw
        : typeof raw === "string"
          ? Number.parseFloat(raw)
          : Number.NaN;
    if (Number.isFinite(width) && width > bestWidth && index < columnCount) {
      bestWidth = width;
      best = index;
    }
  });
  return best;
}

type RowProps = { children?: ReactNode; className?: unknown };
type CellProps = { className?: unknown };
type TdProps = {
  children?: ReactNode;
  "data-label"?: string | undefined;
  "data-mobile-primary"?: string | undefined;
  colSpan?: number | undefined;
};

function decorateRows(
  node: ReactNode,
  labels: string[],
  primaryIndex: number,
): ReactNode {
  return Children.map(node, (child) => {
    if (!isValidElement<RowProps>(child)) return child;
    if (child.type === Fragment) {
      return (
        <Fragment key={child.key}>
          {decorateRows(child.props.children, labels, primaryIndex)}
        </Fragment>
      );
    }
    if (child.type !== "tr") return child;
    const cells = Children.toArray(child.props.children).filter(
      (cell): cell is ReactElement<CellProps> =>
        isValidElement<CellProps>(cell),
    );
    const classPrimary = cells.findIndex((cell) =>
      String(cell.props.className ?? "").includes("cell-primary"),
    );
    const primary = String(child.props.className ?? "").includes(
      "catalog-table__child",
    )
      ? -1
      : classPrimary >= 0
        ? classPrimary
        : primaryIndex;
    let cellIndex = 0;
    const mapped = Children.map(child.props.children, (cell) => {
      if (!isValidElement<TdProps>(cell) || cell.type !== "td") return cell;
      const index = cellIndex;
      cellIndex += 1;
      if (cell.props.colSpan !== undefined) return cell;
      return cloneElement(cell, {
        "data-label": cell.props["data-label"] ?? labels[index] ?? "",
        "data-mobile-primary": index === primary ? "true" : undefined,
      });
    });
    return cloneElement(child, undefined, mapped);
  });
}

export function CatalogTable({
  testId,
  wrapRef,
  padY,
  wrapClassName,
  colgroup,
  total,
  headers,
  label,
  children,
}: {
  testId: string;
  wrapRef?: RefObject<HTMLDivElement | null> | undefined;
  padY?: number;
  wrapClassName?: string | undefined;
  colgroup?: ReactNode;
  total: number;
  headers: ReactNode[];
  label?: string;
  children: ReactNode;
}) {
  const labels = headers.map(labelText);
  const primaryIndex = primaryColumnIndex(colgroup, headers.length);
  return (
    <div
      className={
        wrapClassName === undefined
          ? "catalog-table-wrap"
          : `catalog-table-wrap ${wrapClassName}`
      }
      ref={wrapRef}
      style={
        padY === undefined
          ? undefined
          : ({ "--row-pad": `${padY}px` } as CSSProperties)
      }
    >
      <table className="catalog-table" data-testid={testId} aria-label={label}>
        {colgroup}
        <thead>
          <tr>{headers}</tr>
        </thead>
        <tbody>
          {total === 0 ? (
            <tr>
              <td colSpan={headers.length} className="catalog-table__empty">
                {labelFor("empty", "list")}
              </td>
            </tr>
          ) : (
            decorateRows(children, labels, primaryIndex)
          )}
        </tbody>
      </table>
    </div>
  );
}
