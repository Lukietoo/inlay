# Components and credits

The private evaluation build and public repository contain the following dependencies. The code and the models have separate terms.

- [SegFormer B0](https://huggingface.co/nvidia/segformer-b0-finetuned-ade-512-512), trained on ADE20K. The [quantized ONNX weights](https://huggingface.co/Xenova/segformer-b0-finetuned-ade-512-512/tree/d3e5499fa8701ff0453ca940a8dfeae39b2f1504) in `dist/models/seg.onnx` are covered by the [NVIDIA Source Code License for SegFormer](dist/models/seg-license). Use is limited to noncommercial research and evaluation. Replace this model or obtain suitable rights before commercial use.
- [MobileNetV4 Conv Small](https://huggingface.co/timm/mobilenetv4_conv_small.e2400_r224_in1k), trained by Ross Wightman with timm. The [ONNX Community export](https://huggingface.co/onnx-community/mobilenetv4_conv_small.e2400_r224_in1k/tree/3ba07f12712fa58fd6b3d661f9909c9e332c5005) in `dist/models/mobile.onnx` is used with the [Apache 2.0 license](dist/models/apache.lic).
- [ONNX Runtime Web 1.23.2](https://github.com/microsoft/onnxruntime/tree/v1.23.2) by Microsoft. The WASM runtime and JavaScript loaders are distributed with the [MIT license](dist/models/ort.lic) and [third-party notices](dist/models/thirdparty.lic).
- The DM Sans and Bodoni Moda font files are distributed with their [DM Sans](dist/type/DM-Sans-OFL.txt) and [Bodoni Moda](dist/type/Bodoni-OFL.txt) Open Font Licenses.
- Inlay's three staged interiors and their portrait compositions were AI-generated for the project. The film uses an original synthesized score and an animated overlay rendered from the room annotations.
- Catalog prices, merchant names and listing thumbnails come from the linked retailers. The [catalog](dist/catalog.json) includes the individual listing URLs and variant IDs. Inlay references product images at their source. The film shows selected alternatives for comparison. No retailer sponsorship is implied.
