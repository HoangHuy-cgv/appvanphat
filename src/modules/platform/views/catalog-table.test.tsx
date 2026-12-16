import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { CatalogTable } from "./CatalogTable.tsx";

describe("CatalogTable", () => {
  it("renders scoped headers and the accessible table label", () => {
    const html = renderToStaticMarkup(
      <CatalogTable
        testId="probe-list"
        total={1}
        label="Danh sách đối tác"
        headers={[
          <th scope="col" key="name">
            Tên
          </th>,
        ]}
      >
        <tr>
          <td>Acme</td>
        </tr>
      </CatalogTable>,
    );
    expect(html).toContain('aria-label="Danh sách đối tác"');
    expect(html).toContain('<th scope="col">Tên</th>');
  });

  it("labels every cell and marks the primary column for mobile cards", () => {
    const html = renderToStaticMarkup(
      <CatalogTable
        testId="probe-list"
        total={1}
        label="Danh sách đối tác"
        headers={[
          <th scope="col" key="code">
            Mã
          </th>,
          <th scope="col" key="name">
            Tên
          </th>,
        ]}
        colgroup={
          <colgroup>
            <col style={{ width: "20%" }} />
            <col style={{ width: "80%" }} />
          </colgroup>
        }
      >
        <tr>
          <td>DT-1</td>
          <td>Acme</td>
        </tr>
      </CatalogTable>,
    );
    expect(html).toContain('data-label="Mã"');
    expect(html).toContain('data-label="Tên"');
    expect(html).toContain('data-mobile-primary="true">Acme');
  });
});
