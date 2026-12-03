/** Stable id inserted by the tenant migration. Do not change it. */
export const NITRO_LABS_BUSINESS_ID = "biz_nitro_labs";

export const NITRO_LABS_SLUG = "nitro-labs";

export function currentBusinessSlug() {
  const slug = process.env.BUSINESS_SLUG?.trim();
  return slug || NITRO_LABS_SLUG;
}

export const TENANT_MODELS = [
  "Product",
  "Variant",
  "Customer",
  "Invoice",
  "InvoiceItem",
  "Payment",
  "Supplier",
  "Expense",
  "StockIn",
  "StockAdjustment",
  "ReturnRecord",
  "ReturnItem",
  "ExchangeItem",
  "Location",
  "InventoryMovement",
  "PurchaseOrder",
  "PurchaseOrderLine",
  "SupplierPayment",
  "AuditLog",
  "ApiKey",
  "IdempotencyKey",
  "Collection",
  "CollectionProduct",
  "CatalogDiscount",
  "StorefrontSettings",
  "Counter",
] as const;

export type TenantModel = (typeof TENANT_MODELS)[number];

const TENANT_MODEL_SET = new Set<string>(TENANT_MODELS);

export function isTenantModel(model: string | undefined): model is TenantModel {
  return Boolean(model && TENANT_MODEL_SET.has(model));
}

export const TENANT_DELEGATE: Record<TenantModel, string> = {
  Product: "product",
  Variant: "variant",
  Customer: "customer",
  Invoice: "invoice",
  InvoiceItem: "invoiceItem",
  Payment: "payment",
  Supplier: "supplier",
  Expense: "expense",
  StockIn: "stockIn",
  StockAdjustment: "stockAdjustment",
  ReturnRecord: "returnRecord",
  ReturnItem: "returnItem",
  ExchangeItem: "exchangeItem",
  Location: "location",
  InventoryMovement: "inventoryMovement",
  PurchaseOrder: "purchaseOrder",
  PurchaseOrderLine: "purchaseOrderLine",
  SupplierPayment: "supplierPayment",
  AuditLog: "auditLog",
  ApiKey: "apiKey",
  IdempotencyKey: "idempotencyKey",
  Collection: "collection",
  CollectionProduct: "collectionProduct",
  CatalogDiscount: "catalogDiscount",
  StorefrontSettings: "storefrontSettings",
  Counter: "counter",
};
