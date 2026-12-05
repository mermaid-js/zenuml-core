from pathlib import Path
import hashlib, json, os, re, selectors, signal, subprocess, time

root=Path(__file__).parent
evidence=Path(os.environ["ORACLE_OUT"])
work=evidence/"watch-cases"
work.mkdir(exist_ok=True)

def route(repo, markdown):
    inp=work/("input.md" if markdown else "input.zenuml")
    out=work/("output.md" if markdown else "output.svg")
    image=work/"input-zenuml-0.svg"
    for p in (out,image):
        p.unlink(missing_ok=True)
    def write(label):
        source=f"A B\nA->B: {label}\n"
        inp.write_text(f"## example\n```zenuml\n{source}```\n" if markdown else source)
    def fingerprint():
        return tuple(hashlib.sha256(p.read_bytes()).hexdigest() for p in (out,image) if p.exists())
    write("Before")
    entry=json.loads((repo/"package.json").read_text())["bin"]["zenuml"]
    proc=subprocess.Popen(["bun","--preload",str(root/"no-dom.cjs"),entry,"--watch","-i",str(inp),"-o",str(out)],cwd=repo,bufsize=0,stderr=subprocess.PIPE,stdout=subprocess.PIPE)
    s=selectors.DefaultSelector()
    s.register(proc.stderr,selectors.EVENT_READ)
    logs=[]
    def wait_render():
        limit=time.monotonic()+20
        while time.monotonic()<limit:
            if not s.select(1): continue
            raw=proc.stderr.readline()
            assert raw, proc.poll()
            msg=re.sub(rb"^\[\d\d:\d\d:\d\d\] ",b"",raw).decode().strip()
            logs.append(msg)
            if msg=="Rendered "+str(inp)+" -> done": return
        raise AssertionError(logs)
    try:
        wait_render()
        a=fingerprint()
        # The CLI logs the initial render just before it registers fs.watch.
        # Let the event loop arm the watcher before modifying the file.
        time.sleep(0.25)
        write("After")
        wait_render()
        b=fingerprint()
        assert len(a)==len(b)==(2 if markdown else 1) and a!=b
        proc.send_signal(signal.SIGINT)
        out_stream,errors=proc.communicate(timeout=15)
        return (a,b,logs,proc.returncode,out_stream,errors)
    finally:
        s.close()
        if proc.poll() is None: proc.kill()
        proc.wait()
rows = {}
for markdown in (False,True):
    lhs,rhs=(route(Path(os.environ[key]),markdown) for key in ("ORACLE_BASE","ORACLE_ROOT"))
    rows["Markdown" if markdown else "DSL"] = dict(equal=lhs==rhs, baseline=repr(lhs), candidate=repr(rhs))
(evidence/"watch.json").write_text(json.dumps(rows, indent=2))
assert all(row["equal"] for row in rows.values()), "CLI watch differs"
