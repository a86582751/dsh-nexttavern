# NextTavern AnyDoc

`dsh-nexttavern-anydoc@0.1.0-nexttavern.5` is based on
[beancookie/dsh-plugin-anydoc 0.1.0](https://github.com/beancookie/dsh-plugin-anydoc/tree/3af159ed06f62f3d2c61ab21c6a2475c71efbfa4).
The upstream plugin declares MIT in its README. The local `LICENSE` carries
those MIT terms. The current development candidate targets Harness `>=0.4.0-rc.2`.

The package manager selects the optional `@firecrawl/anydoc@0.2.5` parser
and binding at installation. Document conversion runs locally. Missing native
bindings leave UTF-8 text and Markdown reading available.

The parser and its platform-native bindings
are copyright (c) 2026 Sideguide Technologies Inc. under MIT. The installed
plugin includes the complete terms in `LICENSE.firecrawl-anydoc`.
The source tag and npm engine package share commit
`0a6a4fd29e5c0315972de348fa63de8e767f632e`. The exact archive integrity is
`sha512-NUWjZXOhyvPVXUgBrRs5ukXzmjNYwdJ2DPqHjsDsiSgWP1gbo+zJj0GRpEoo2z1O4Vz6sdg9QeJvUURksO4AxA==`.
The [upstream MIT text](https://github.com/firecrawl/anydoc/blob/0a6a4fd29e5c0315972de348fa63de8e767f632e/LICENSE)
also covers `@firecrawl/anydoc-win32-x64-msvc@0.2.5` and the engine's other bindings.

Changes: the package has the independent `dsh-nexttavern-anydoc` identity;
the historical conservative Markdown normalizer runs before returning or
writing converted output; the tool remains named `anydoc`. It reads through
the caller's official filesystem capability, supports UTF-8 text and explicit
character windows, and caches converted documents by provider/target/version
with bounded memory. Output-file calls write the full document through the
host's write-intent policy; conversion cannot overwrite its source.
Calls that write an output file are classified as exclusive by the host tool
scheduler to avoid parallel overwrites; read-only conversion remains parallel.

AnyDoc handles document reading, including DOCX. The official host provides
uploading and attachment UI. NextTavern's own export module writes novel and
card Markdown.
