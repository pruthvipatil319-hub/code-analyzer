import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { detectLanguage } from '../server/languageDetect.ts';

describe('detectLanguage', () => {
  it('detects supported languages accurately from file extensions', () => {
    assert.equal(detectLanguage('x = 1', 'handler.py').detected, 'python');
    assert.equal(detectLanguage('const x = 1;', 'index.js').detected, 'javascript');
    assert.equal(detectLanguage('export function Btn() { return <div />; }', 'Btn.jsx').detected, 'javascript');
    assert.equal(detectLanguage('const x: number = 1;', 'app.ts').detected, 'typescript');
    assert.equal(detectLanguage('export const C = () => <span />;', 'Card.tsx').detected, 'typescript');
  });

  it('flags unsupported file extensions with clear explanations', () => {
    for (const [ext, expectedLabel] of [
      ['go', 'Go'],
      ['rs', 'Rust'],
      ['java', 'Java'],
      ['rb', 'Ruby'],
      ['sql', 'SQL'],
    ] as const) {
      const res = detectLanguage('content', `sample.${ext}`);
      assert.equal(res.detected, 'unsupported');
      assert.equal(res.label, expectedLabel);
      assert.match(res.reason, /Python, JavaScript, and TypeScript/);
    }
  });

  it('infers Python, TypeScript, and JavaScript from code heuristics without filenames', () => {
    const py = detectLanguage('def greet(name):\n    print(name)\n');
    assert.equal(py.detected, 'python');

    const ts = detectLanguage('interface User { id: number; name: string; }\nconst u: User = { id: 1, name: "a" };');
    assert.equal(ts.detected, 'typescript');

    const js = detectLanguage('const items = [1, 2];\nconsole.log(items.map((x) => x * 2));');
    assert.equal(js.detected, 'javascript');
  });

  it('identifies unsupported languages from syntax signatures without filenames', () => {
    const goCode = 'package main\nimport "fmt"\nfunc main() {\n  fmt.Println("hi")\n}';
    assert.equal(detectLanguage(goCode).detected, 'unsupported');
    assert.equal(detectLanguage(goCode).label, 'Go');

    const rustCode = 'fn main() {\n  let mut x = 1;\n  println!("{}", x);\n}';
    assert.equal(detectLanguage(rustCode).detected, 'unsupported');
    assert.equal(detectLanguage(rustCode).label, 'Rust');

    const phpCode = '<?php\necho "hello";\n?>';
    assert.equal(detectLanguage(phpCode).detected, 'unsupported');
    assert.equal(detectLanguage(phpCode).label, 'PHP');

    const sqlCode = 'SELECT id, email FROM users WHERE active = 1;';
    assert.equal(detectLanguage(sqlCode).detected, 'unsupported');
    assert.equal(detectLanguage(sqlCode).label, 'SQL');
  });
});
