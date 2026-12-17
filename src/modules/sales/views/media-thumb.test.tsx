import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { MediaThumb } from "./MediaThumb.tsx";
import { DimCell, QuoteChipButton } from "./quotation-chips.tsx";

describe("MediaThumb", () => {
  it("renders no_print hint in thumb layout", () => {
    const html = renderToStaticMarkup(
      <MediaThumb printType="no_print" designFileKey={null} />,
    );
    expect(html).toContain("Không in");
    expect(html).not.toContain("quote-design-input");
  });

  it("renders read-only thumb states for empty, image, and pdf", () => {
    const empty = renderToStaticMarkup(
      <MediaThumb printType="rotogravure" designFileKey={null} />,
    );
    expect(empty).toContain("Hình chụp / mẫu");

    const image = renderToStaticMarkup(
      <MediaThumb
        printType="rotogravure"
        designFileKey="design-file-abc.png"
      />,
    );
    expect(image).toContain("<img");
    expect(image).toContain("design-file-abc.png");

    const pdf = renderToStaticMarkup(
      <MediaThumb printType="rotogravure" designFileKey="files/spec.pdf" />,
    );
    expect(pdf).toContain("Mở file");
    expect(pdf).not.toContain("<img");
  });

  it("renders editable thumb states with and without designFileKey", () => {
    const empty = renderToStaticMarkup(
      <MediaThumb printType="rotogravure" designFileKey={null} editable />,
    );
    expect(empty).toContain('data-testid="quote-design-input"');
    expect(empty).toContain('placeholder="+ Thêm hình"');
    expect(empty).toContain('data-testid="design-file-upload"');
    expect(empty).not.toContain('aria-label="Xóa hình"');

    const populated = renderToStaticMarkup(
      <MediaThumb
        printType="rotogravure"
        designFileKey="files/art.png"
        editable
      />,
    );
    expect(populated).toContain("<img");
    expect(populated).toContain('value="files/art.png"');
    expect(populated).toContain('aria-label="Xóa hình"');
  });

  it("renders wide layout across printType, editable, and designFileKey branches", () => {
    const noPrint = renderToStaticMarkup(
      <MediaThumb
        printType="no_print"
        designFileKey={null}
        layout="wide"
        editable
        headerTitle="Ghi chú"
      >
        <textarea defaultValue="note" />
      </MediaThumb>,
    );
    expect(noPrint).toContain("Ghi chú");
    expect(noPrint).not.toContain("+ Thêm hình");
    expect(noPrint).not.toContain('data-testid="quote-design-input"');

    const emptyEditable = renderToStaticMarkup(
      <MediaThumb
        printType="rotogravure"
        designFileKey={null}
        layout="wide"
        editable
      />,
    );
    expect(emptyEditable).toContain("Ghi chú xin giá");
    expect(emptyEditable).toContain("+ Thêm hình");
    expect(emptyEditable).not.toContain('data-testid="quote-media-card"');

    const imgEditable = renderToStaticMarkup(
      <MediaThumb
        printType="rotogravure"
        designFileKey="design-file-123.png"
        layout="wide"
        editable
      />,
    );
    expect(imgEditable).toContain('data-testid="quote-media-card"');
    expect(imgEditable).toContain("Hình mẫu");
    expect(imgEditable).toContain("Đổi ảnh");
    expect(imgEditable).toContain("Xóa");
    expect(imgEditable).toContain("<img");

    const pdfReadonly = renderToStaticMarkup(
      <MediaThumb
        printType="rotogravure"
        designFileKey="uploads/custom-art.pdf"
        layout="wide"
      />,
    );
    expect(pdfReadonly).toContain('data-testid="quote-media-card"');
    expect(pdfReadonly).toContain("custom-art.pdf");
    expect(pdfReadonly).toContain("Mở file");
    expect(pdfReadonly).not.toContain("Đổi ảnh");
  });
});

describe("quotation-chips DimCell and QuoteChipButton", () => {
  it("renders DimCell with and without unit", () => {
    const withUnit = renderToStaticMarkup(
      <DimCell
        label="Ngang"
        testId="dim-width"
        value="120"
        unit="mm"
        onChange={() => {}}
      />,
    );
    expect(withUnit).toContain('data-testid="dim-width"');
    expect(withUnit).toContain("Ngang");
    expect(withUnit).toContain("mm");

    const withoutUnit = renderToStaticMarkup(
      <DimCell
        label="Số lượng"
        testId="dim-qty"
        value=""
        onChange={() => {}}
      />,
    );
    expect(withoutUnit).toContain('data-testid="dim-qty"');
    expect(withoutUnit).toContain("Số lượng");
  });

  it("renders QuoteChipButton active, locked, and disabled states", () => {
    const active = renderToStaticMarkup(
      <QuoteChipButton testId="chip-a" active title="Active chip">
        In ống đồng
      </QuoteChipButton>,
    );
    expect(active).toContain("quote-chip is-on");
    expect(active).toContain('title="Active chip"');
    expect(active).not.toContain("disabled");

    const locked = renderToStaticMarkup(
      <QuoteChipButton testId="chip-b" locked>
        Khóa
      </QuoteChipButton>,
    );
    expect(locked).toContain("quote-chip is-locked");
    expect(locked).toContain("disabled");

    const disabled = renderToStaticMarkup(
      <QuoteChipButton testId="chip-c" disabled>
        Tắt
      </QuoteChipButton>,
    );
    expect(disabled).toContain("disabled");
  });
});
