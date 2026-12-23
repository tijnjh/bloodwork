<div align="center">
  <h1>Bloodwork</h1>
  <p>Unofficial playground for <a href="https://blood-lang.org">blood</a>, sister of <a href="https://github.com/tijnjh/webground">WebGround</a></p>
</div>

### Current features

- Clean interface
- VSCode's Monaco editor, with blood's own grammar
- Compiles to wasm and runs in your browser
- Errors underlined where they happen, crashes with the function names
- Dev and release builds
- Fast code sharing without an account

Use it at https://bloodwork.tijn.dev

### Not there yet

- Threads, files, sockets and args. `race` does not build for wasm
- `dbg()` prints nothing, and `provide { std.sys.Host }` swallows output
- `main` can only ask for `std.sys.Stdio` and a clock frozen at 0
- More than one file, packages and `test` blocks

### Running it locally

```sh
pnpm install
pnpm dev # http://localhost:4040
```

Needs blood, node 26 and a `wasm-ld` (`brew install lld`, or the `rust-lld` that rustup already installed, which it finds by itself).

```sh
pnpm lint
pnpm build
pnpm test # compiles the examples with your blood and runs them
```

### How it works

```
browser ── /api/compile ── compiler/ ── blood build --target wasm32
   └── web worker runs the wasm
```

- A browser cannot start blood, so `compiler/` is a small node service. It builds everything in one warm package, one request at a time.
- blood has no stdout on wasm32. A second file next to your program provides `std.sys.Stdio` by calling into javascript, your program is compiled as written.
- A crash is a bare `unreachable`. The trap code is read from wasm memory, and a dev build keeps function names in the stack.

### Online

A push to `main` is built and deployed by Cloudflare. `worker/` serves the pages and passes `/api/compile` on to `compiler/`, which runs in a [container](https://developers.cloudflare.com/containers/) built from the `Dockerfile`. The image is warmed up with the examples while it is built.

Compiling runs code from whoever wrote the program (`@derive`):

- On macOS the compiler is sandboxed: no network, no writing outside `.work/`, no reading your home folder
- Online the container is the sandbox: its own VM, no internet, no secrets, not root. **On linux there is no other sandbox**, so do not run `compiler/` for strangers anywhere else
- There is one shared compiler, so a hostile program could meddle with what others get back until it goes to sleep
- 30 compiles a minute per address

`src/grammar/` is blood's textmate grammar, MIT, see its license. MonoLisa is under [its own license](https://www.monolisa.dev/license).
