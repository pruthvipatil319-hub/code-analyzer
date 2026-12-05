import type { Finding, SupportedLanguage } from '../src/types/codelens.ts';

export interface LocalRefactorResult {
  improvedCode: string | null;
  note?: string;
}

export function generateLocalRefactor(
  code: string,
  language: SupportedLanguage,
  findings: Finding[],
): LocalRefactorResult {
  if (findings.length === 0) {
    return {
      improvedCode: null,
      note: 'No automated edits needed — static checks found no issues to patch.',
    };
  }

  // Do not rewrite syntactically broken code automatically without AI context
  if (findings.some((f) => f.category === 'syntax')) {
    return {
      improvedCode: null,
      note: 'Fix the syntax error first before applying automated code improvements.',
    };
  }

  let updated = code;
  const appliedNotes: string[] = [];

  if (language === 'python') {
    if (/([A-Za-z0-9_)\]])\s*==\s*None\b/.test(updated)) {
      updated = updated.replace(/([A-Za-z0-9_)\]])\s*==\s*None\b/g, '$1 is None');
      appliedNotes.push("replaced '== None' with 'is None'");
    }
    if (/([A-Za-z0-9_)\]])\s*!=\s*None\b/.test(updated)) {
      updated = updated.replace(/([A-Za-z0-9_)\]])\s*!=\s*None\b/g, '$1 is not None');
      appliedNotes.push("replaced '!= None' with 'is not None'");
    }
    if (/^(\s*)except\s*:/m.test(updated)) {
      updated = updated.replace(/^(\s*)except\s*:/gm, '$1except Exception as exc:');
      appliedNotes.push("narrowed bare 'except:' to 'except Exception as exc:'");
    }
    if (/\byaml\.load\s*\(([^,)]+)\)/.test(updated)) {
      updated = updated.replace(/\byaml\.load\s*\(([^,)]+)\)/g, 'yaml.safe_load($1)');
      appliedNotes.push("switched 'yaml.load()' to 'yaml.safe_load()'");
    }
  } else {
    // Conservative JS/TS replacements
    if (/([^=!<>])={2}([^=])/g.test(updated)) {
      const next = updated.replace(/([^=!<>])={2}([^=])/g, (match, pre: string, post: string, offset: number, full: string) => {
        const after = full.slice(offset + match.length - 1).trimStart();
        const before = full.slice(0, offset + pre.length).trimEnd();
        if (after.startsWith('null') || before.endsWith('null')) return match;
        return `${pre}===${post}`;
      });
      if (next !== updated) {
        updated = next;
        appliedNotes.push("upgraded loose '==' to strict '==='");
      }
    }

    if (/([^!])!=([^=])/g.test(updated)) {
      const next = updated.replace(/([^!])!=([^=])/g, (match, pre: string, post: string, offset: number, full: string) => {
        const after = full.slice(offset + match.length - 1).trimStart();
        const before = full.slice(0, offset + pre.length).trimEnd();
        if (after.startsWith('null') || before.endsWith('null')) return match;
        return `${pre}!==${post}`;
      });
      if (next !== updated) {
        updated = next;
        appliedNotes.push("upgraded loose '!=' to strict '!=='");
      }
    }

    if (/^\s*var\s+/m.test(updated)) {
      updated = updated.replace(/^(\s*)var\s+/gm, '$1let ');
      appliedNotes.push("replaced 'var' with block-scoped 'let'");
    }

    if (/\.innerHTML\s*=/g.test(updated)) {
      updated = updated.replace(/\.innerHTML\s*=/g, '.textContent =');
      appliedNotes.push("replaced '.innerHTML =' with safe '.textContent ='");
    }
  }

  if (updated === code) {
    return {
      improvedCode: null,
      note: 'Review the suggested fixes in Findings — complex logic or security changes require manual updates in Local analysis mode.',
    };
  }

  return {
    improvedCode: updated,
    note: `Local mechanical cleanup applied (${appliedNotes.join('; ')}). Review complex logic findings before shipping.`,
  };
}
