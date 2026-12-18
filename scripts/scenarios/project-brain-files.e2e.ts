/// <reference lib="dom" />
import { expect } from "e2e";
import { test, WEB } from "./t3.ts";

// A single page of ASCII text keeps offsets deterministic and exercises the actual PDF.js layer.
function referencePage() {
  const text = "BT /F1 18 Tf 24 240 Td (Keep stereo channels separate) Tj ET";
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Count 1 /Kids [3 0 R] >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 420 300] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>",
    `<< /Length ${text.length} >>\nstream\n${text}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let pdf = "%PDF-1.4\n";
  let offsets = "0000000000 65535 f \n";
  for (const [index, object] of objects.entries()) {
    offsets += String(pdf.length).padStart(10, "0") + " 00000 n \n";
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
  }
  return new TextEncoder().encode(
    pdf +
      `xref\n0 6\n${offsets}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${pdf.length}\n%%EOF`,
  );
}

test(
  "Clip visible Markdown and PDF text from the project files into one tray",
  WEB,
  async ({ t3, app, browser, screen }) => {
    const project = await t3.project("Audio", {
      "mix.md": "# Guidelines\n\nExport stems separately\n",
      "notes.pdf": referencePage(),
    });
    const thread = await t3.thread({ project, title: "Mix checklist", messages: ["Start"] });
    await browser.setViewport({ width: 1440, height: 900 });
    await t3.open(thread);
    const button = (name: string) => screen.getByRole("button", name, { exact: true });
    await button("Second Brain").waitFor();
    const openFile = async (name: string) => {
      await browser.keyboard.press("Control+p");
      await screen.getByPlaceholder("Search files…").fill(name);
      await screen.getByRole("option", name, { exact: false }).tap();
    };
    const clip = async (selector: string, label: string) => {
      await browser.locator(selector).first().waitFor({ timeout: 20_000 });
      const line = await browser.evaluate((query: string) => {
        const node = document.querySelector(query)!;
        const range = document.createRange();
        range.selectNodeContents(node);
        const rect = range.getBoundingClientRect();
        return { x: rect.left + 1, y: rect.top + rect.height / 2, end: rect.right - 1 };
      }, selector);
      await browser.mouse.move(line.x, line.y);
      await browser.mouse.down();
      await browser.mouse.move(line.x + 8, line.y);
      await browser.mouse.move(line.end, line.y);
      await browser.mouse.up();
      await button("Add to context").waitFor();
      await app.screenshot(label);
      await button("Add to context").click();
    };
    await openFile("mix.md");
    await button("Show rendered markdown").click();
    await clip("[data-markdown-find-row] p", "brain-markdown-clip");
    await screen.getByTestId("brain-composer-bar").waitFor();
    // Match the desktop shell where the native browser PDF plugin is unavailable.
    await browser.evaluate(() => {
      Object.defineProperty(navigator, "pdfViewerEnabled", { value: false, configurable: true });
      return null;
    });
    await openFile("notes.pdf");
    await clip("[data-pdf-text-layer] span", "brain-pdf-clip");
    await screen.getByRole("button", /Context tray\s*2/).click();
    await button("Insert into chat").waitFor();
    await app.screenshot("brain-file-tray");
    await button("Insert into chat").click();
    const text = await browser.evaluate(
      () => document.querySelector('[data-testid="composer-editor"]')?.textContent ?? "",
    );
    expect(text).toContain("mix.md");
    expect(text).toContain("Export stems separately");
    expect(text).toContain("notes.pdf");
    expect(text).toContain("p. 1");
    expect(text).toContain("Keep stereo channels separate");
  },
);
