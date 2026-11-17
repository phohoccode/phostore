# Delivery artifact QA

## Automated evidence

- Original file bytes: PDF, PNG, JPEG, CSV, XLSX and unknown MIME labels.
  These are binary passthrough fixtures, not actual supplier documents.
- Unknown MIME uses application/octet-stream; Unicode filenames and unsafe
  filename/header rejection are covered.
- Single file direct download, multiple-file ZIP and explicit format=zip.
- Supplier input at 512 KiB and one byte over; aggregate ZIP above 8 MiB.
- Telegram rejection and uncertain-send behavior remain covered by worker tests.
- Customer link download retains ownership, grant and CSRF checks.
- Generic artifact client functions retain deprecated ZIP aliases. Responses
  expose artifactAvailable while preserving zipAvailable for older clients.

## Observability

The shared customer artifact builder emits JSON events:

- customer.artifact.built: DIRECT or ZIP, byte count, forceZip, binaryFallback.
- customer.artifact.failed: SIZE_LIMIT or INVALID_ARTIFACT, forceZip.

These events count artifact generation, not confirmed receipt by the customer.
They exclude payloads, filenames, download URLs and raw error messages.
Supplier input validation still applies before generation. Its 512 KiB limit
has not been raised. No metrics backend or alert rules are configured here.

## Staging evidence still required

No staging URL, authenticated test session or real supplier samples were
available during this check. Browser inventory contained only a blank tab.
Automated fixtures do not establish compatibility with every supplier schema.

On staging, use a dedicated test customer and existing test orders:

1. Download one real sample for each supplier/format from desktop and mobile.
2. Compare byte length and SHA-256 to the supplier source without logging secrets.
3. Confirm original filename, Unicode name, Content-Type and attachment headers.
4. Request format=zip and verify the extracted bytes match the source.
5. Confirm another customer cannot download the order and CSRF checks still apply.
6. Exercise private test-chat delivery, clear rejection, timeout and reconciliation.
7. Confirm failures never become DELIVERED and uncertain sends are not auto-retried.

Record deployment commit, supplier, browser, format, size, result and sanitized
request identifier. Do not paste customer credentials or file contents here.
