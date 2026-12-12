import TableCell from "@tiptap/extension-table-cell";
import TableHeader from "@tiptap/extension-table-header";
import { Extension, Mark } from "@tiptap/core";

/**
 * Custom TableCell extension that supports a `backgroundColor` attribute.
 * The color is stored as a node attribute and rendered as an inline `style`
 * on the <td> element. When parsing existing HTML, it reads the background-color
 * from the `style` attribute.
 */
export const TableCellWithColor = TableCell.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      backgroundColor: {
        default: null,
        parseHTML: (element) => {
          const style = element.getAttribute("style") || "";
          const match = style.match(/background-color:\s*([^;]+)/i);
          return match ? match[1] : null;
        },
        renderHTML: (attributes) => {
          if (!attributes.backgroundColor) return {};
          return {
            style: `background-color: ${attributes.backgroundColor}`,
          };
        },
      },
    };
  },
});

/**
 * Custom TableHeader extension that supports a `backgroundColor` attribute.
 * Same logic as TableCellWithColor, applied to <th> elements.
 */
export const TableHeaderWithColor = TableHeader.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      backgroundColor: {
        default: null,
        parseHTML: (element) => {
          const style = element.getAttribute("style") || "";
          const match = style.match(/background-color:\s*([^;]+)/i);
          return match ? match[1] : null;
        },
        renderHTML: (attributes) => {
          if (!attributes.backgroundColor) return {};
          return {
            style: `background-color: ${attributes.backgroundColor}`,
          };
        },
      },
    };
  },
});

/**
 * Global `textAlign` attribute for paragraphs and headings, parsed from the
 * inline `text-align` style of pasted source content so alignment survives
 * pasting (paste-fidelity only — the toolbar doesn't manage it).
 */
export const PastedTextAlign = Extension.create({
  name: "pastedTextAlign",
  addGlobalAttributes() {
    return [
      {
        types: ["paragraph", "heading"],
        attributes: {
          textAlign: {
            default: null,
            parseHTML: (element) => {
              const align = element.style?.textAlign;
              return align && align !== "start" ? align : null;
            },
            renderHTML: (attributes) => {
              if (!attributes.textAlign) return {};
              return { style: `text-align: ${attributes.textAlign}` };
            },
          },
        },
      },
    ];
  },
});

/**
 * Paste-fidelity marks: keep <sub>/<sup> from pasted source HTML. There are
 * no toolbar buttons on purpose — they exist so content pasted from other
 * sources keeps its formatting instead of being flattened by the schema.
 */
export const SubscriptMark = Mark.create({
  name: "subscript",
  parseHTML() {
    return [{ tag: "sub" }];
  },
  renderHTML({ HTMLAttributes }) {
    return ["sub", HTMLAttributes, 0];
  },
});

export const SuperscriptMark = Mark.create({
  name: "superscript",
  parseHTML() {
    return [{ tag: "sup" }];
  },
  renderHTML({ HTMLAttributes }) {
    return ["sup", HTMLAttributes, 0];
  },
});
