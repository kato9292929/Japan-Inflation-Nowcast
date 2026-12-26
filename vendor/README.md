# vendor

npm にまだ出ていない版のパッケージファイル（`npm pack` の出力）。

- `x402jp-delivery-receipt-verify-0.2.0.tgz`・`x402jp-delivery-receipt-seller-0.2.0.tgz`
  - kato9292929/delivery-receipt の main（e725b07）から作った。中身は公開リポジトリと同じ（MIT）。
  - 作り方：`npm ci && npm test && npm pack -w packages/verify -w packages/seller`
  - npm に 0.2.0 が出たら、package.json の 2 行を `^0.2.0` に戻し、`npm install` して、このディレクトリを消す。
