# 1.1.0 release preparation

- The plugin version moves from 1.0.8 to 1.1.0.
- Declared engine support is limited to OIE 4.6.0 and 4.7.0, in every supplied engine descriptor.
- Compile-time engine baseline: 4.6.0. Compilation and declared runtime support are separate.
- Catalog engine bounds: 4.6.0 through 4.7.0, inclusive. Publishing workflows retain both bounds from the tagged manifest.
- Maven, engine descriptor, catalog, and Web Administrator package versions are synchronized where supplied. Web Administrator API requirements are independent of engine release numbers and remain unchanged.

Before publishing, test the exact 1.1.0 ZIP on both declared engines. Verify installation, loading after restart, Swing and Web Administrator functionality, permission and error handling, and upgrade from 1.0.8.
