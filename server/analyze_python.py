import ast
import json
import re
import sys

SECRET_NAME_RE = re.compile(
    r"(secret|password|passwd|pwd|api_?key|auth_?token|access_?token|private_?key|client_?secret|jwt_?secret)",
    re.IGNORECASE,
)
SAFE_NAME_SUFFIX_RE = re.compile(
    r"(hash|hashed|input|label|error|msg|message|prompt|field|hint|length|min|max|header|name|env|var)",
    re.IGNORECASE,
)
PLACEHOLDER_RE = re.compile(
    r"^(changeme|replace|your[_-]|my[_-]|example|sample|dummy|test|placeholder|\*+|x+|todo|<.*>)$",
    re.IGNORECASE,
)


def is_likely_placeholder(value: str) -> bool:
    s = value.strip()
    if len(s) < 8:
        return True
    if PLACEHOLDER_RE.match(s):
        return True
    if s.startswith(("MY_", "YOUR_", "ENV_", "${", "{{")):
        return True
    if " " in s and len(s.split()) >= 3:
        # Plain English sentence / UI message rather than a credential
        return True
    return False


def make_finding(
    fid: str,
    source: str,
    title: str,
    category: str,
    severity: str,
    line_start: int,
    line_end: int,
    explanation: str,
    why_it_matters: str,
    suggested_fix: str,
    confidence: str,
    is_potential_risk: bool,
    column: int | None = None,
) -> dict:
    item = {
        "id": fid,
        "source": source,
        "title": title,
        "category": category,
        "severity": severity,
        "lineStart": max(1, int(line_start)),
        "lineEnd": max(1, int(line_end or line_start)),
        "explanation": explanation,
        "whyItMatters": why_it_matters,
        "suggestedFix": suggested_fix,
        "confidence": confidence,
        "isPotentialRisk": is_potential_risk,
    }
    if column is not None:
        item["column"] = max(1, int(column))
    return item


class PythonAnalyzer(ast.NodeVisitor):
    def __init__(self, source_lines: list[str]) -> None:
        self.findings: list[dict] = []
        self.lines = source_lines
        self.in_try = 0
        self.counter = 0
        self.dynamic_sql_vars: set[str] = set()

    def next_id(self, prefix: str) -> str:
        self.counter += 1
        return f"py-{prefix}-{self.counter}"

    def add(self, **kwargs) -> None:
        self.findings.append(make_finding(**kwargs))

    def visit_FunctionDef(self, node: ast.FunctionDef) -> None:
        self._check_mutable_defaults(node)
        self.generic_visit(node)

    def visit_AsyncFunctionDef(self, node: ast.AsyncFunctionDef) -> None:
        self._check_mutable_defaults(node)
        self.generic_visit(node)

    def _check_mutable_defaults(self, node: ast.FunctionDef | ast.AsyncFunctionDef) -> None:
        defaults = list(node.args.defaults) + [d for d in node.args.kw_defaults if d is not None]
        for default in defaults:
            if isinstance(default, (ast.List, ast.Dict, ast.Set)):
                kind = type(default).__name__.lower()
                self.add(
                    fid=self.next_id("mutable-default"),
                    source="local-ast",
                    title=f"Mutable default {kind} in function '{node.name}'",
                    category="bug",
                    severity="medium",
                    line_start=default.lineno,
                    line_end=getattr(default, "end_lineno", default.lineno),
                    explanation=(
                        f"The parameter default in '{node.name}' uses a mutable {kind}. "
                        "In Python, default arguments are created once when the function is defined, "
                        "so every call that omits this argument shares and mutates the same object."
                    ),
                    why_it_matters="Changes made during one function call leak unexpectedly into future calls.",
                    suggested_fix="Use None as the default value and initialize a new container inside the function (e.g. items = items or []).",
                    confidence="high",
                    is_potential_risk=False,
                )

    def visit_Try(self, node: ast.Try) -> None:
        self.in_try += 1
        for stmt in node.body:
            self.visit(stmt)
        self.in_try -= 1
        for handler in node.handlers:
            self.visit(handler)
        for stmt in node.orelse:
            self.visit(stmt)
        for stmt in node.finalbody:
            self.visit(stmt)

    def visit_ExceptHandler(self, node: ast.ExceptHandler) -> None:
        if node.type is None:
            self.add(
                fid=self.next_id("bare-except"),
                source="local-ast",
                title="Bare 'except:' catches system exit and keyboard interrupts",
                category="reliability",
                severity="medium",
                line_start=node.lineno,
                line_end=getattr(node, "end_lineno", node.lineno),
                explanation=(
                    "A bare 'except:' clause catches every exception, including KeyboardInterrupt, "
                    "SystemExit, and typos like NameError."
                ),
                why_it_matters="It hides real programming bugs and can prevent the process from shutting down cleanly.",
                suggested_fix="Catch the specific exception class you expect (such as ValueError or OSError) and log or handle it explicitly.",
                confidence="high",
                is_potential_risk=False,
            )
        elif (
            isinstance(node.type, ast.Name)
            and node.type.id == "Exception"
            and len(node.body) == 1
            and (
                isinstance(node.body[0], ast.Pass)
                or (
                    isinstance(node.body[0], ast.Expr)
                    and isinstance(node.body[0].value, ast.Constant)
                    and node.body[0].value.value is Ellipsis
                )
            )
        ):
            self.add(
                fid=self.next_id("silent-except"),
                source="local-ast",
                title="Broad 'except Exception' silently ignores failures",
                category="reliability",
                severity="medium",
                line_start=node.lineno,
                line_end=getattr(node, "end_lineno", node.lineno),
                explanation="This except block catches all standard exceptions and discards them with pass.",
                why_it_matters="Silent failure makes debugging difficult and can leave data in a partially updated state.",
                suggested_fix="Catch a narrower exception type, log the failure, or re-raise when recovery isn't possible.",
                confidence="high",
                is_potential_risk=False,
            )
        self.generic_visit(node)

    def visit_Compare(self, node: ast.Compare) -> None:
        for op, comp in zip(node.ops, node.comparators):
            if isinstance(op, (ast.Eq, ast.NotEq)) and isinstance(comp, ast.Constant) and comp.value is None:
                replacement = "is None" if isinstance(op, ast.Eq) else "is not None"
                self.add(
                    fid=self.next_id("none-eq"),
                    source="local-ast",
                    title=f"Use '{replacement}' instead of equality check with None",
                    category="maintainability",
                    severity="low",
                    line_start=node.lineno,
                    line_end=getattr(node, "end_lineno", node.lineno),
                    explanation="Comparing with None using == or != triggers custom __eq__ methods instead of identity checking.",
                    why_it_matters="Custom objects can override == and return unexpected results when compared to None.",
                    suggested_fix=f"Replace the comparison with '{replacement}'.",
                    confidence="high",
                    is_potential_risk=False,
                )
        self.generic_visit(node)

    def visit_Assign(self, node: ast.Assign) -> None:
        if isinstance(node.value, ast.Constant) and isinstance(node.value.value, str):
            for target in node.targets:
                if isinstance(target, ast.Name):
                    self._check_secret_binding(target.id, node.value.value, node.lineno)
                    self.dynamic_sql_vars.discard(target.id)
        elif self._looks_like_sql_concat(node.value):
            for target in node.targets:
                if isinstance(target, ast.Name):
                    self.dynamic_sql_vars.add(target.id)
        self.generic_visit(node)

    def visit_AnnAssign(self, node: ast.AnnAssign) -> None:
        if (
            isinstance(node.target, ast.Name)
            and node.value is not None
            and isinstance(node.value, ast.Constant)
            and isinstance(node.value.value, str)
        ):
            self._check_secret_binding(node.target.id, node.value.value, node.lineno)
            self.dynamic_sql_vars.discard(node.target.id)
        elif isinstance(node.target, ast.Name) and node.value is not None and self._looks_like_sql_concat(node.value):
            self.dynamic_sql_vars.add(node.target.id)
        self.generic_visit(node)

    def _check_secret_binding(self, name: str, val: str, lineno: int) -> None:
        if SECRET_NAME_RE.search(name) and not SAFE_NAME_SUFFIX_RE.search(name) and not is_likely_placeholder(val):
            self.add(
                fid=self.next_id("secret"),
                source="local-static",
                title=f"Potential hard-coded credential in '{name}'",
                category="security",
                severity="high",
                line_start=lineno,
                line_end=lineno,
                explanation=(
                    f"The variable '{name}' appears to store a secret or password as a literal string in source code."
                ),
                why_it_matters="Credentials committed to source control can be leaked to anyone with repository or build access.",
                suggested_fix="Read the credential from an environment variable (e.g. os.environ['...']) or a secrets manager instead.",
                confidence="medium",
                is_potential_risk=True,
            )

    def visit_Call(self, node: ast.Call) -> None:
        func_name = self._get_call_name(node.func)
        line_start = node.lineno
        line_end = getattr(node, "end_lineno", node.lineno)

        if func_name in ("eval", "exec"):
            self.add(
                fid=self.next_id("eval"),
                source="local-ast",
                title=f"Dynamic code execution via '{func_name}()'",
                category="security",
                severity="high",
                line_start=line_start,
                line_end=line_end,
                explanation=f"Calling '{func_name}()' compiles and executes a string as Python code at runtime.",
                why_it_matters="If any part of the string comes from user input or external data, an attacker can run arbitrary Python code.",
                suggested_fix="Replace eval/exec with explicit parsing such as json.loads(), ast.literal_eval(), or a dictionary lookup.",
                confidence="high",
                is_potential_risk=True,
            )

        elif func_name in ("pickle.loads", "pickle.load", "marshal.loads", "marshal.load"):
            self.add(
                fid=self.next_id("pickle"),
                source="local-ast",
                title=f"Unsafe deserialization with '{func_name}()'",
                category="security",
                severity="high",
                line_start=line_start,
                line_end=line_end,
                explanation=f"'{func_name}()' can instantiate arbitrary Python objects and execute code during unpickling.",
                why_it_matters="Untrusted pickle payloads can lead to arbitrary code execution.",
                suggested_fix="Use a data-only serialization format like JSON (json.loads) for untrusted data.",
                confidence="medium",
                is_potential_risk=True,
            )

        elif func_name == "yaml.load":
            has_safe_loader = any(
                kw.arg == "Loader"
                and isinstance(kw.value, (ast.Name, ast.Attribute))
                and "SafeLoader" in self._get_call_name(kw.value)
                for kw in node.keywords
            )
            if not has_safe_loader:
                self.add(
                    fid=self.next_id("yaml"),
                    source="local-ast",
                    title="Unsafe YAML loading without SafeLoader",
                    category="security",
                    severity="high",
                    line_start=line_start,
                    line_end=line_end,
                    explanation="Calling yaml.load() without SafeLoader allows construction of arbitrary Python objects.",
                    why_it_matters="Parsing untrusted YAML with an unrestricted loader can execute arbitrary code.",
                    suggested_fix="Use yaml.safe_load(...) instead of yaml.load(...).",
                    confidence="high",
                    is_potential_risk=True,
                )

        elif func_name == "os.system" or (
            func_name.startswith("subprocess.")
            and any(
                kw.arg == "shell"
                and isinstance(kw.value, ast.Constant)
                and kw.value.value is True
                for kw in node.keywords
            )
        ):
            self.add(
                fid=self.next_id("shell"),
                source="local-ast",
                title=f"Shell command invocation via '{func_name}()'",
                category="security",
                severity="high",
                line_start=line_start,
                line_end=line_end,
                explanation="Running commands through a system shell interprets special characters like ;, |, and &&.",
                why_it_matters="If user-controlled values are interpolated into the command, attackers can inject additional shell commands.",
                suggested_fix="Pass a list of arguments to subprocess.run([...], shell=False) instead of a shell command string.",
                confidence="high",
                is_potential_risk=True,
            )

        elif isinstance(node.func, ast.Attribute) and node.func.attr in ("execute", "executemany") and node.args:
            query_arg = node.args[0]
            is_tainted_var = isinstance(query_arg, ast.Name) and query_arg.id in self.dynamic_sql_vars
            if self._looks_like_sql_concat(query_arg) or is_tainted_var:
                self.add(
                    fid=self.next_id("sqli"),
                    source="local-static",
                    title="Potential SQL injection via dynamic query string",
                    category="security",
                    severity="critical",
                    line_start=line_start,
                    line_end=line_end,
                    explanation="The SQL query passed to .execute() is built with string formatting or concatenation instead of query parameters.",
                    why_it_matters="Interpolating unescaped input into SQL statements lets callers alter query logic or read unauthorized data.",
                    suggested_fix="Pass a static SQL string with placeholders and a tuple of parameters: cursor.execute('SELECT ... WHERE id = ?', (user_id,)).",
                    confidence="high",
                    is_potential_risk=True,
                )

        elif func_name == "int" and node.args and self._contains_input_call(node.args[0]) and self.in_try == 0:
            self.add(
                fid=self.next_id("input-int"),
                source="local-static",
                title="Unchecked int(input()) conversion without error handling",
                category="reliability",
                severity="medium",
                line_start=line_start,
                line_end=line_end,
                explanation="Converting user input with int(input()) outside a try/except block will crash with ValueError on non-numeric text.",
                why_it_matters="Unexpected or malformed input causes an unhandled crash instead of a helpful validation message.",
                suggested_fix="Wrap int(input(...)) in a try/except ValueError block and prompt again or return a validation error.",
                confidence="high",
                is_potential_risk=False,
            )

        self.generic_visit(node)

    def _contains_input_call(self, expr: ast.AST) -> bool:
        for child in ast.walk(expr):
            if isinstance(child, ast.Call) and isinstance(child.func, ast.Name) and child.func.id == "input":
                return True
        return False

    def _looks_like_sql_concat(self, expr: ast.AST) -> bool:
        if isinstance(expr, ast.JoinedStr):
            return any(isinstance(v, ast.FormattedValue) for v in expr.values)
        if isinstance(expr, ast.BinOp) and isinstance(expr.op, (ast.Add, ast.Mod)):
            return True
        if (
            isinstance(expr, ast.Call)
            and isinstance(expr.func, ast.Attribute)
            and expr.func.attr == "format"
        ):
            return True
        return False

    def _get_call_name(self, node: ast.AST) -> str:
        if isinstance(node, ast.Name):
            return node.id
        if isinstance(node, ast.Attribute):
            parent = self._get_call_name(node.value)
            return f"{parent}.{node.attr}" if parent else node.attr
        return ""


def main() -> None:
    raw = sys.stdin.read()
    payload = json.loads(raw)
    code = payload.get("code", "")
    lines = code.splitlines()

    try:
        tree = ast.parse(code)
    except SyntaxError as exc:
        lineno = exc.lineno or 1
        col = exc.offset or 1
        msg = exc.msg or "Invalid Python syntax"
        finding = make_finding(
            fid="py-syntax-1",
            source="local-ast",
            title=f"Python syntax error: {msg}",
            category="syntax",
            severity="critical",
            line_start=lineno,
            line_end=lineno,
            column=col,
            explanation=f"Python's parser could not understand the syntax near line {lineno}, column {col} ({msg}).",
            why_it_matters="Code with syntax errors cannot be parsed or executed until the structure is fixed.",
            suggested_fix="Check missing colons (:), unclosed parentheses/quotes, or mismatched indentation on or right before this line.",
            confidence="high",
            is_potential_risk=False,
        )
        print(json.dumps({"syntaxError": True, "findings": [finding]}))
        return

    analyzer = PythonAnalyzer(lines)
    analyzer.visit(tree)
    print(json.dumps({"syntaxError": False, "findings": analyzer.findings}))


if __name__ == "__main__":
    main()
