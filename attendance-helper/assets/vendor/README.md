本目錄的套件只在選擇檔案後按需載入；上傳頁程式本身不在首屏載入。

- SheetJS Community Edition 0.20.3，Apache-2.0，來源：https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js 。用於讀取 XLS、XLSX、CSV 及產生 XLSX。此版本高於 CVE-2023-30533 和 CVE-2024-22363 的受影響版本；npm 上的 0.18.5 不使用。
- PDF.js 4.8.69，Apache-2.0，來源 pdfjs-dist。停用 PDF 的動態腳本執行（`isEvalSupported: false`）。
- fflate 0.8.4，MIT，來源 npm 發行版；用於 DOCX。解壓前限制 ZIP 條目和宣告的解壓大小。
