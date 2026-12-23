<div align="center">
  <h1>bloodwork</h1>
  <p>unofficial playground for <a href="https://blood-lang.org">blood</a></p>
</div>

Use it at https://bloodwork.tijn.dev

sister project of [WebGround](https://github.com/tijnjh/webground), but for blood. it compiles your code to wasm on the server and runs it in your browser

### current features

- clean interface
- VSCode's Monaco editor, with blood's own grammar
- autocomplete for your own names, keywords and the parts of std that run here
- hover a name to see what it is
- errors show up after the line while you type
- format with ⇧⌥F or from the menu, it indents and wraps long lines
- errors underlined where they happen, crashes show function names
- dev and release builds
- fast code sharing without an account

### not there yet

- threads, files, sockets, args, multiple files, packages and `test` blocks. `race` does not build for wasm
- `dbg()` prints nothing, and `provide { std.sys.Host }` swallows output
- `main` can only ask for `std.sys.Stdio` and a clock frozen at 0

### running it locally

```sh
pnpm install
pnpm dev # http://localhost:4040
```

needs blood, node 26 and a `wasm-ld` (`brew install lld`, or the `rust-lld` rustup already installed, which it finds by itself)

dont run the compiler service for strangers on linux, there is no sandbox there. on macos and in the deployed container it is sandboxed

the grammar in `src/grammar/` is blood's, MIT, see its license. MonoLisa is under [its own license](https://www.monolisa.dev/license)
