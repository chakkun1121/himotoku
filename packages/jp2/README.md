# JPEG 2000

デスクトップと Android の Rust コードと、ブラウザーの Worker で同じ OpenJPEG バックエンドを使います。ライセンスは [OpenJPEG-LICENSE.txt](../../public/OpenJPEG-LICENSE.txt) です。

Rust コードや依存関係を変更したときは、Zig 0.14.1 を PATH に置き、リポジトリ直下で次を実行して同梱の `codec.wasm` も更新します。通常のアプリビルドに Zig は不要です。

```sh
rustup target add wasm32-wasip1
sh packages/jp2/build-wasm.sh
bun run test:browser
```

Worker は一回の処理で破棄します。WASI のファイルシステムは使いません。品質値 0 は可逆、1〜100 は非可逆です。
