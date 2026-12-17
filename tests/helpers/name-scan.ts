import { parseSync } from 'vite';

// 決めた名前（大域の `window`・`process` など）への参照を、構文木（Vite の `parseSync`。oxc）で探す
// （docs/architecture.md S2c2-3 (c)）。共有の層（src/share/）と MCP のサーバー（src/mcp/）が、ブラウザだけの
// もの・Node.js だけのものに触らないことを確かめる。型の検査（DOM の型の有無）に加えた、2 つ目の網。

/** 構文木の節（`type` を持つオブジェクト）。 */
type AstNode = { readonly type: string; readonly start?: number } & Readonly<Record<string, unknown>>;

function isNode(value: unknown): value is AstNode {
  return value !== null && typeof value === 'object' && typeof (value as { readonly type?: unknown }).type === 'string';
}

/** 名前が、参照でなく、プロパティやメンバーの名前として書かれる場所（`obj.name`・`{ name: 1 }` の `name`）。 */
function isPropertyName(parent: AstNode | undefined, key: string): boolean {
  if (parent === undefined || parent.computed === true) {
    return false;
  }
  switch (parent.type) {
    case 'MemberExpression':
      return key === 'property';
    case 'Property':
      // `{ name }`（略記）は、値の側が参照。キーの側は名前。
      return key === 'key';
    case 'MethodDefinition':
    case 'PropertyDefinition':
    case 'AccessorProperty':
    case 'TSPropertySignature':
    case 'TSMethodSignature':
    case 'TSAbstractPropertyDefinition':
    case 'TSAbstractMethodDefinition':
      return key === 'key';
    case 'TSQualifiedName':
      return key === 'right';
    case 'ImportSpecifier':
    case 'ExportSpecifier':
      // `import { a as b }` の `a`・`export { a as b }` の `b` は、ほかのモジュールの名前。
      return key === 'imported' || key === 'exported';
    default:
      return false;
  }
}

/** 見つけた参照 1 つ。 */
export interface NameReference {
  readonly name: string;
  /** ソースの中の位置（UTF-16）。 */
  readonly start: number;
}

/**
 * `file` に書かれた `source` の中の、`names` のどれかへの参照（識別子）を、書かれた順に返す。プロパティの
 * 名前（`obj.window`・`{ window: 1 }` のキー）は参照でない。コメントと文字列の中は見ない。同じ名前の局所の
 * 変数への参照も数える（厳しい側）。読めないソースは例外にする。
 */
export function nameReferences(file: string, source: string, names: ReadonlySet<string>): NameReference[] {
  const result = parseSync(file, source);
  if (result.errors.length > 0) {
    throw new Error(`${file} を読めない: ${result.errors.map((error) => error.message).join(' / ')}`);
  }
  const found: NameReference[] = [];
  const visit = (value: unknown, parent: AstNode | undefined, key: string): void => {
    if (Array.isArray(value)) {
      for (const item of value) {
        visit(item, parent, key);
      }
      return;
    }
    if (value === null || typeof value !== 'object') {
      return;
    }
    if (isNode(value)) {
      if (
        value.type === 'Identifier' &&
        typeof value.name === 'string' &&
        names.has(value.name) &&
        !isPropertyName(parent, key)
      ) {
        found.push({ name: value.name, start: value.start ?? 0 });
      }
      for (const [childKey, child] of Object.entries(value)) {
        visit(child, value, childKey);
      }
      return;
    }
    for (const [childKey, child] of Object.entries(value)) {
      visit(child, parent, childKey);
    }
  };
  visit(result.program, undefined, '');
  return found.sort((a, b) => a.start - b.start);
}
