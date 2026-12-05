"""Compare CLI exit status, output channels and files for the same invocation."""
from pathlib import Path
import hashlib, json, os, shutil, subprocess

evidence=Path(os.environ["ORACLE_OUT"])
p=evidence/"cli-case"
p.mkdir(exist_ok=True)
p.joinpath("good.zenuml").write_text("A B\nA->B.hi()")
p.joinpath("bad.zenuml").write_text("A.m(")
p.joinpath("cases.md").write_text("## title\n```zenuml Case\nA->B.hi()\n```\n")
p.joinpath("config.json").write_text('{"theme":"dark","scale":1}')
ok=str(p/"good.zenuml")
bad=str(p/"bad.zenuml")
md=str(p/"cases.md")
missing=str(p/"missing.zenuml")
out=p/"out"
values=[
 ([],None),(["--help"],None),(["--version"],None),(["-i"],None),(["--input"],None),
 (["--check","-i",ok],None),(["--check","-i",bad],None),
 (["--check","--json","-i",ok,"-i",bad,"-i",missing],None),
 (["--check","-i",bad,"-i",missing],None),
 (["--parse","-i",ok],None),(["--parse","-i",bad],None),
 (["--parse","-i",missing],None),(["--parse","-i",ok,"-i",bad],None),
 (["--parse","-i","-"],b"A->B: hello"),
 (["-i","-","-o","-"],b"A->B: hello"),
 (["-i",ok,"-o","-","-c",str(p/"config.json")],None),
 (["-i",ok,"-o",str(out/"good.svg")],None),
 (["-i",ok,"-q","-o",str(out/"good.png")],None),
 (["-i",str(p/"*.zenuml"),"-o",str(out)],None),
 (["-i",ok,"-i",bad,"-o",str(out/"forbidden.svg")],None),
 (["-i",md,"--md","-o",str(out/"result.md")],None),
 (["-i",ok,"--md"],None),(["-i",ok,"-i",md,"--md"],None),
 (["-i",ok,"--watch","--check"],None),
 (["-i",ok,"--watch","--parse"],None),(["-i","-","--watch"],None),
]
baseline=Path(os.environ["ORACLE_BASE"])
final=Path(os.environ["ORACLE_ROOT"])
def capture(repo, args, stdin):
 shutil.rmtree(out,ignore_errors=True)
 out.mkdir()
 entry=json.loads((repo/"package.json").read_text())["bin"]["zenuml"]
 r=subprocess.run(["bun","--preload",str(Path(__file__).with_name("no-dom.cjs")),entry,*args],input=stdin or b"",cwd=repo,capture_output=True,timeout=30)
 return r.returncode,r.stdout,r.stderr,{str(f.relative_to(out)):hashlib.sha256(f.read_bytes()).hexdigest() for f in out.rglob("*") if f.is_file()}
differences=[]
for i,(args, stdin) in enumerate(values):
 expected=capture(baseline,args,stdin)
 actual=capture(final,args,stdin)
 if actual!=expected:
  differences.append(dict(case=i, args=args, baseline=repr(expected), candidate=repr(actual)))
(evidence/"cli.json").write_text(json.dumps(dict(calls=len(values), differences=differences), indent=2))
assert not differences, f"{len(differences)} CLI differences"
