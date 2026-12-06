"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import LockResetIcon from "@mui/icons-material/LockReset";
import CloseIcon from "@mui/icons-material/Close";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutlineOutlined";
import VisibilityIcon from "@mui/icons-material/VisibilityOutlined";
import VisibilityOffIcon from "@mui/icons-material/VisibilityOffOutlined";
import { defaultProductCaution, defaultProductUsage, getProductSizePlaceholder, mergeProductCategories, productCategories } from "../../lib/catalog";
import { notifyProductCatalogUpdate, subscribeToProductCatalogUpdates } from "../../lib/product-catalog-updates";
import { ORDER_STATUS_OPTIONS, getOrderStatusLabel } from "../../lib/order-status";
import { getPaymentStatusLabel, PAYMENT_STATUS_OPTIONS } from "../../lib/payment-status";
import { MAX_PRODUCT_PRICE } from "../../lib/products";
import BrandWordmark from "../components/brand-wordmark";
import SalesDashboard from "../sales/sales-dashboard";

const money = new Intl.NumberFormat("en-GH", { style: "currency", currency: "GHS", minimumFractionDigits: 2 });
const emptyForm = { name: "", category: "Dresses", sizePrices: [{ size: "", price: "" }], stockQuantity: "", image: "", description: "", howToUse: defaultProductUsage, caution: defaultProductCaution };
const LOW_STOCK_THRESHOLD = 5;
const DASHBOARD_REFRESH_INTERVAL_MS = 10_000;
const adminSections = [
  { id: "add-products", label: "Add Products" },
  { id: "manage-products", label: "Manage Products" },
  { id: "manage-categories", label: "Manage Categories" },
  { id: "orders", label: "Orders" },
  { id: "sales-dashboard", label: "Sales Dashboard" },
  { id: "manage-password", label: "Manage Password" },
];

async function readApiResponse(response) {
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || "The request could not be completed.");
  return body;
}

async function uploadImageFile(file) {
  if (file.size < 1 || file.size > 5 * 1024 * 1024) throw new Error("Image file must be smaller than 5 MB.");
  if (!file.type.startsWith("image/")) throw new Error("File must be an image.");
  const formData = new FormData();
  formData.append("file", file);
  const { url } = await readApiResponse(await fetch("/api/admin/upload-image", { method: "POST", body: formData }));
  return url;
}

function toggleAdminDropdown(event) {
  event.preventDefault();
  event.stopPropagation();
  const details = event.currentTarget.closest("details");
  if (!details) throw new Error("Admin dropdown controls must be inside a details element.");
  details.open = !details.open;
  const expanded = String(details.open);
  event.currentTarget.setAttribute("aria-expanded", expanded);
  event.currentTarget.setAttribute("aria-label", `${details.open ? "Collapse" : "Expand"} ${event.currentTarget.dataset.dropdownLabel}`);
}

export default function AdminDashboard({ username }) {
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState(productCategories);
  const [activeSection, setActiveSection] = useState("add-products");
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [addingProduct, setAddingProduct] = useState(false);
  const addingProductRef = useRef(false);
  const [categoryDraft, setCategoryDraft] = useState("");
  const [categorySaving, setCategorySaving] = useState(false);
  const [categoryRemoving, setCategoryRemoving] = useState("");
  const [categoryRemoval, setCategoryRemoval] = useState(null);
  const [productCategoryDrafts, setProductCategoryDrafts] = useState({});
  const [catalogueRetryKey, setCatalogueRetryKey] = useState(0);
  const [catalogueLoading, setCatalogueLoading] = useState(true);
  const [nameDrafts, setNameDrafts] = useState({});
  const [priceDrafts, setPriceDrafts] = useState({});
  const [sizePriceDrafts, setSizePriceDrafts] = useState({});
  const [stockDrafts, setStockDrafts] = useState({});
  const [savingProductIds, setSavingProductIds] = useState({});
  const [editingProductId, setEditingProductId] = useState(null);
  const [message, setMessage] = useState("");
  const [uploadingImage, setUploadingImage] = useState(false);
  const [databaseReady, setDatabaseReady] = useState(false);
  const [stockRefreshError, setStockRefreshError] = useState("");
  const [orders, setOrders] = useState([]);
  const [ordersLoading, setOrdersLoading] = useState(true);
  const [ordersError, setOrdersError] = useState("");
  const [ordersNotice, setOrdersNotice] = useState("");
  const [updatingOrderIds, setUpdatingOrderIds] = useState({});
  const orderStatusMutationVersion = useRef(0);
  const orderStatusUpdatesInFlight = useRef(0);
  const [securityPanelOpen, setSecurityPanelOpen] = useState(false);
  const [credentialTarget, setCredentialTarget] = useState("admin");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [securitySaving, setSecuritySaving] = useState(false);
  const [securityFeedback, setSecurityFeedback] = useState(null);
  const [salesUsername, setSalesUsername] = useState("");
  const [salesPassword, setSalesPassword] = useState("");
  const [salesPasswordConfirm, setSalesPasswordConfirm] = useState("");
  const [showSalesPassword, setShowSalesPassword] = useState(false);
  const [showSalesPasswordConfirm, setShowSalesPasswordConfirm] = useState(false);
  const [salesAccessLoading, setSalesAccessLoading] = useState(false);
  const knownLowStockProductIds = useRef(null);
  const router = useRouter();

  useEffect(() => {
    let cancelled = false;
    let requestInFlight = false;
    async function loadCatalogue() {
      if (requestInFlight) return;
      requestInFlight = true;
      try {
        const { products: saved, categories: savedCategories } = await readApiResponse(await fetch("/api/admin/products", { cache: "no-store" }));
        if (cancelled) return;
        if (!Array.isArray(saved)) throw new Error("The product inventory response is invalid.");
        if (!Array.isArray(savedCategories)) throw new Error("The product categories response is invalid.");
        const availableCategories = mergeProductCategories(productCategories, savedCategories);
        setProducts(saved);
        setCategories(availableCategories);
        setForm((current) => availableCategories.some((category) => category.toLowerCase() === current.category.toLowerCase())
          ? current
          : { ...current, category: availableCategories[0] || "" });
        setDatabaseReady(true);
        setStockRefreshError("");

        const lowStockProducts = saved.filter((product) => product.stockQuantity <= LOW_STOCK_THRESHOLD);
        const previousLowStockProductIds = knownLowStockProductIds.current;
        knownLowStockProductIds.current = new Set(lowStockProducts.map((product) => product.id));
        const newlyLowStockProducts = previousLowStockProductIds
          ? lowStockProducts.filter((product) => !previousLowStockProductIds.has(product.id))
          : [];
        if (newlyLowStockProducts.length && typeof Notification !== "undefined" && Notification.permission === "granted") {
          new Notification(newlyLowStockProducts.length === 1 ? "Low stock alert" : `${newlyLowStockProducts.length} low stock alerts`, {
            body: newlyLowStockProducts.map((product) => `${product.name}: ${product.stockQuantity} ${product.stockQuantity === 1 ? "unit" : "units"} left`).join("\n"),
            tag: "virtuous-matess-ventures-low-stock",
          });
        }
      } catch (error) {
        if (!cancelled && knownLowStockProductIds.current === null) {
          setDatabaseReady(false);
          setMessage(error.message);
        } else if (!cancelled) {
          setStockRefreshError(error.message || "Could not refresh inventory.");
        }
      } finally {
        requestInFlight = false;
        if (!cancelled) setCatalogueLoading(false);
      }
    }
    void loadCatalogue();
    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible") void loadCatalogue();
    };
    const unsubscribeFromProductUpdates = subscribeToProductCatalogUpdates(refreshWhenVisible);
    const interval = window.setInterval(refreshWhenVisible, DASHBOARD_REFRESH_INTERVAL_MS);
    const onFocus = refreshWhenVisible;
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", refreshWhenVisible);
    return () => {
      cancelled = true;
      unsubscribeFromProductUpdates();
      window.clearInterval(interval);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
    };
  }, [catalogueRetryKey]);

  useEffect(() => {
    if (activeSection !== "orders") return undefined;
    let cancelled = false;
    let requestInFlight = false;

    async function loadOrders() {
      if (cancelled || requestInFlight || orderStatusUpdatesInFlight.current > 0 || document.visibilityState === "hidden") return;
      requestInFlight = true;
      const requestVersion = orderStatusMutationVersion.current;
      try {
        const { orders: savedOrders } = await readApiResponse(await fetch("/api/admin/orders", { cache: "no-store" }));
        if (!Array.isArray(savedOrders)) throw new Error("The orders response is invalid.");
        if (!cancelled && requestVersion === orderStatusMutationVersion.current) {
          setOrders(savedOrders);
          setOrdersError("");
        }
      } catch (error) {
        if (!cancelled && requestVersion === orderStatusMutationVersion.current) {
          setOrdersError(error.message || "Could not load orders.");
        }
      } finally {
        requestInFlight = false;
        if (!cancelled) setOrdersLoading(false);
      }
    }

    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible") void loadOrders();
    };
    void loadOrders();
    const interval = window.setInterval(refreshWhenVisible, DASHBOARD_REFRESH_INTERVAL_MS);
    window.addEventListener("focus", refreshWhenVisible);
    document.addEventListener("visibilitychange", refreshWhenVisible);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
      window.removeEventListener("focus", refreshWhenVisible);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
    };
  }, [activeSection]);

  useEffect(() => {
    if (!securityPanelOpen || credentialTarget !== "sales") return undefined;
    let active = true;
    void fetch("/api/admin/sales-credentials", { cache: "no-store" })
      .then(readApiResponse)
      .then(({ username: savedUsername }) => {
        if (active) setSalesUsername(savedUsername);
      })
      .catch((error) => {
        if (active) setSecurityFeedback({ type: "error", message: error.message || "Could not load sales login settings." });
      })
      .finally(() => {
        if (active) setSalesAccessLoading(false);
      });
    return () => { active = false; };
  }, [securityPanelOpen, credentialTarget]);

  useEffect(() => {
    if (!message || !databaseReady) return;
    const timer = window.setTimeout(() => setMessage(""), 2800);
    return () => window.clearTimeout(timer);
  }, [message, databaseReady]);

  async function addProduct(event) {
    event.preventDefault();
    if (addingProductRef.current) return;
    if (uploadingImage) return;
    if (!databaseReady) return;
    if (!form.image) { setMessage("Upload a product image."); return; }
    const sizePrices = form.sizePrices.map((option) => ({
      size: option.size.trim(),
      price: Number(option.price),
    }));
    if (sizePrices.some((option) => !option.size
      || option.size.length > 100
      || !Number.isFinite(option.price)
      || option.price <= 0
      || option.price > MAX_PRODUCT_PRICE)) {
      setMessage(`Enter a size and a price between GHS 0.01 and GHS ${MAX_PRODUCT_PRICE.toLocaleString("en-GH", { minimumFractionDigits: 2 })} for every option.`);
      return;
    }
    if (new Set(sizePrices.map((option) => option.size.toLowerCase())).size !== sizePrices.length) {
      setMessage("Each size must be unique.");
      return;
    }
    if (sizePrices.length > 100) {
      setMessage("A product can have up to 100 size options.");
      return;
    }
    const description = form.description.trim() || "A thoughtfully selected piece for everyday style and living.";
    const product = { id: crypto.randomUUID(), name: form.name.trim(), category: form.category, price: Math.min(...sizePrices.map((option) => option.price)), size: sizePrices.map((option) => option.size).join(", "), sizePrices, stockQuantity: Number(form.stockQuantity), image: form.image, description, cardDescription: description, howToUse: form.howToUse.trim() || defaultProductUsage, caution: form.caution.trim() || defaultProductCaution, badge: "Just added" };
    addingProductRef.current = true;
    setAddingProduct(true);
    try {
      const { product: saved } = await readApiResponse(await fetch("/api/admin/products", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ product }) }));
      setProducts((current) => [saved, ...current]);
      notifyProductCatalogUpdate();
      setForm(emptyForm);
      setMessage(`${saved.name} has been published.`);
    } catch (error) { setMessage(error.message); }
    finally {
      addingProductRef.current = false;
      setAddingProduct(false);
    }
  }

  async function addCategory(event) {
    event.preventDefault();
    if (!databaseReady || categorySaving) return;
    const name = categoryDraft.trim().replace(/\s+/g, " ");
    if (!name) { setMessage("Enter a category name."); return; }
    if (name.length > 50) { setMessage("Category names must be 50 characters or fewer."); return; }
    setCategorySaving(true);
    try {
      const { category } = await readApiResponse(await fetch("/api/admin/categories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      }));
      setCategories((current) => mergeProductCategories(current, [category]));
      setForm((current) => ({ ...current, category }));
      setCategoryDraft("");
      notifyProductCatalogUpdate();
      setMessage(`${category} has been added as a category.`);
    } catch (error) { setMessage(error.message); }
    finally { setCategorySaving(false); }
  }

  function requestCategoryRemoval(categoryName) {
    if (!databaseReady || categorySaving || categoryRemoving) return;
    const categoryKey = categoryName.toLowerCase();
    const destinations = categories.filter((category) => category.toLowerCase() !== categoryKey);
    const productCount = products.filter((product) => product.category.toLowerCase() === categoryKey).length;
    if (productCount > 0 && destinations.length === 0) {
      setMessage("Add another category before removing this one so its products have a destination.");
      return;
    }
    setCategoryRemoval({ name: categoryName, replacementCategory: destinations[0] || "" });
  }

  async function removeCategory() {
    if (!categoryRemoval || !databaseReady || categorySaving || categoryRemoving) return;
    const { name, replacementCategory } = categoryRemoval;
    const categoryKey = name.toLowerCase();
    const productsToMove = products.filter((product) => product.category.toLowerCase() === categoryKey);
    if (productsToMove.length > 0 && !replacementCategory) {
      setMessage("Choose a destination category for the products.");
      return;
    }

    setCategoryRemoving(name);
    try {
      const { category, movedProducts = 0, replacementCategory: destinationName } = await readApiResponse(await fetch("/api/admin/categories", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          ...(productsToMove.length > 0 ? { replacementCategory } : {}),
        }),
      }));
      setCategories((current) => current.filter((name) => name.toLowerCase() !== category.toLowerCase()));
      const remainingCategories = categories.filter((name) => name.toLowerCase() !== category.toLowerCase());
      const nextFormCategory = destinationName || remainingCategories[0] || "";
      setProducts((current) => current.map((product) =>
        destinationName && product.category.toLowerCase() === category.toLowerCase()
          ? { ...product, category: destinationName }
          : product));
      setForm((current) => current.category.toLowerCase() === category.toLowerCase()
        ? { ...current, category: nextFormCategory }
        : current);
      setProductCategoryDrafts((current) => {
        const next = { ...current };
        for (const product of productsToMove) delete next[product.id];
        for (const [productId, draft] of Object.entries(next)) {
          if (draft.toLowerCase() === category.toLowerCase()) delete next[productId];
        }
        return next;
      });
      setCategoryRemoval(null);
      notifyProductCatalogUpdate();
      setMessage(`${category} has been removed.${movedProducts > 0 ? ` ${movedProducts} ${movedProducts === 1 ? "product was" : "products were"} moved to ${destinationName}.` : ""}`);
    } catch (error) { setMessage(error.message); }
    finally { setCategoryRemoving(""); }
  }

  async function handleImageUpload(event) {
    const file = event.currentTarget.files?.[0];
    if (!file) return;
    if (uploadingImage) return;
    setUploadingImage(true);
    try {
      const url = await uploadImageFile(file);
      setForm({ ...form, image: url });
      setMessage(`${file.name} uploaded.`);
    } catch (error) { setMessage(error.message); }
    finally { setUploadingImage(false); }
  }

  async function deleteProduct(product) {
    try {
      await readApiResponse(await fetch(`/api/admin/products?id=${encodeURIComponent(product.id)}`, { method: "DELETE" }));
      setProducts((current) => current.filter((item) => item.id !== product.id));
      notifyProductCatalogUpdate();
      setMessage(`${product.name} has been removed.`);
    } catch (error) { setMessage(error.message); }
  }

  async function saveProduct(product) {
    const name = (nameDrafts[product.id] ?? product.name).trim();
    const hasSizePrices = Array.isArray(product.sizePrices) && product.sizePrices.length > 1;
    const hasSizePriceDraft = Object.hasOwn(sizePriceDrafts, product.id);
    const priceValue = priceDrafts[product.id] ?? String(product.price);
    const stockQuantityChanged = Object.hasOwn(stockDrafts, product.id);
    const stockValue = stockDrafts[product.id] ?? String(product.stockQuantity);
    const category = productCategoryDrafts[product.id] ?? product.category;
    const price = Number(priceValue);
    const stockQuantity = Number(stockValue);
    const sizePrices = hasSizePrices
      ? product.sizePrices.map((option, index) => ({
        ...option,
        price: Number(sizePriceDrafts[product.id]?.[index] ?? option.price),
      }))
      : [];
    if (!name) {
      setMessage("Enter a product name.");
      return;
    }
    if (name.length > 200) {
      setMessage("Product names must be 200 characters or fewer.");
      return;
    }
    if (!hasSizePrices && (priceValue.trim() === "" || !Number.isFinite(price) || price <= 0)) {
      setMessage("Enter a valid price greater than zero.");
      return;
    }
    if (hasSizePriceDraft && sizePrices.some((option) =>
      !Number.isFinite(option.price)
      || option.price <= 0
      || option.price > MAX_PRODUCT_PRICE
      || Math.abs(option.price * 100 - Math.round(option.price * 100)) >= 1e-8)) {
      setMessage(`Enter a price between GHS 0.01 and GHS ${MAX_PRODUCT_PRICE.toLocaleString("en-GH", { minimumFractionDigits: 2 })} for every size.`);
      return;
    }
    if (stockQuantityChanged && (stockValue.trim() === "" || !Number.isSafeInteger(stockQuantity) || stockQuantity < 0 || stockQuantity > 2_147_483_647)) {
      setMessage("Enter a whole stock quantity between 0 and 2,147,483,647.");
      return;
    }

    setSavingProductIds((current) => ({ ...current, [product.id]: true }));
    try {
      const { product: saved } = await readApiResponse(await fetch("/api/admin/products", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: product.id, name, ...(!hasSizePrices ? { price } : hasSizePriceDraft ? { sizePrices } : {}), ...(stockQuantityChanged ? { stockQuantity } : {}), ...(category !== product.category ? { category } : {}) }),
      }));
      setProducts((current) => current.map((item) => item.id === product.id ? saved : item));
      notifyProductCatalogUpdate();
      setNameDrafts((current) => { const next = { ...current }; delete next[product.id]; return next; });
      setPriceDrafts((current) => { const next = { ...current }; delete next[product.id]; return next; });
      setSizePriceDrafts((current) => { const next = { ...current }; delete next[product.id]; return next; });
      setStockDrafts((current) => { const next = { ...current }; delete next[product.id]; return next; });
      setProductCategoryDrafts((current) => { const next = { ...current }; delete next[product.id]; return next; });
      setEditingProductId(null);
      setMessage(`${saved.name} updated.`);
    } catch (error) {
      setMessage(error.message);
    } finally {
      setSavingProductIds((current) => { const next = { ...current }; delete next[product.id]; return next; });
    }
  }

  async function signOut() {
    await fetch("/api/admin/session", { method: "DELETE" });
    router.replace("/admin");
    router.refresh();
  }

  function selectSection(sectionId) {
    setActiveSection(sectionId);
    setMobileNavOpen(false);
    if (sectionId === "manage-password") {
      if (!securityPanelOpen) toggleSecurityPanel();
      setCredentialTarget("admin");
    } else if (securityPanelOpen) {
      toggleSecurityPanel();
    }
  }

  async function updateOrder(order, field, value, currentValue, label) {
    if (value === currentValue || updatingOrderIds[order.id]) return;
    setOrdersError("");
    setOrdersNotice("");
    setUpdatingOrderIds((current) => ({ ...current, [order.id]: true }));
    orderStatusMutationVersion.current += 1;
    orderStatusUpdatesInFlight.current += 1;
    try {
      const { order: savedOrder } = await readApiResponse(await fetch("/api/admin/orders", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId: order.id, [field]: value }),
      }));
      if (!savedOrder || savedOrder.id !== order.id) throw new Error("The updated order response is invalid.");
      setOrders((current) => current.map((item) => item.id === savedOrder.id ? savedOrder : item));
      const savedValue = field === "paymentStatus" ? savedOrder.payment_status : savedOrder.status;
      setOrdersNotice(`Order #${order.id.slice(0, 8).toUpperCase()} ${label} updated to ${field === "paymentStatus" ? getPaymentStatusLabel(savedValue) : getOrderStatusLabel(savedValue)}.`);
    } catch (error) {
      setOrdersError(error.message || "Could not update the order status.");
    } finally {
      orderStatusUpdatesInFlight.current -= 1;
      setUpdatingOrderIds((current) => {
        const next = { ...current };
        delete next[order.id];
        return next;
      });
    }
  }

  function updateOrderStatus(order, status) {
    return updateOrder(order, "status", status, order.status, "order status");
  }

  function updatePaymentStatus(order, paymentStatus) {
    return updateOrder(order, "paymentStatus", paymentStatus, order.payment_status, "payment status");
  }

  function toggleSecurityPanel() {
    const nextOpen = !securityPanelOpen;
    setSecurityPanelOpen(nextOpen);
    setSalesAccessLoading(nextOpen && credentialTarget === "sales");
    setSecurityFeedback(null);
    if (!nextOpen) {
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setSalesPassword("");
      setSalesPasswordConfirm("");
      setShowSalesPassword(false);
      setShowSalesPasswordConfirm(false);
      setShowCurrentPassword(false);
      setShowNewPassword(false);
      setShowConfirmPassword(false);
    }
  }

  function changeCredentialTarget(event) {
    const target = event.target.value;
    setCredentialTarget(target);
    setSalesAccessLoading(target === "sales");
    setSecurityFeedback(null);
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
    setSalesPassword("");
    setSalesPasswordConfirm("");
    setShowSalesPassword(false);
    setShowSalesPasswordConfirm(false);
    setShowCurrentPassword(false);
    setShowNewPassword(false);
    setShowConfirmPassword(false);
  }

  async function updateSalesLogin(event) {
    event.preventDefault();
    setSecurityFeedback(null);
    if (salesPassword !== salesPasswordConfirm) {
      setSecurityFeedback({ type: "error", message: "The new passwords do not match." });
      return;
    }

    setSecuritySaving(true);
    try {
      const { username: savedUsername } = await readApiResponse(await fetch("/api/admin/sales-credentials", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: salesUsername, password: salesPassword }),
      }));
      setSalesUsername(savedUsername);
      setSalesPassword("");
      setSalesPasswordConfirm("");
      setShowSalesPassword(false);
      setShowSalesPasswordConfirm(false);
      setSecurityFeedback({ type: "success", message: "Salesperson login updated. Existing salesperson sessions have been signed out." });
    } catch (error) {
      setSecurityFeedback({ type: "error", message: error.message || "Could not update sales login settings." });
    } finally {
      setSecuritySaving(false);
    }
  }

  async function updateAdminPassword(event) {
    event.preventDefault();
    setSecurityFeedback(null);
    if (newPassword !== confirmPassword) {
      setSecurityFeedback({ type: "error", message: "The new passwords do not match." });
      return;
    }

    setSecuritySaving(true);
    try {
      await readApiResponse(await fetch("/api/admin/password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword, newPassword }),
      }));
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setShowCurrentPassword(false);
      setShowNewPassword(false);
      setShowConfirmPassword(false);
      setSecurityFeedback({ type: "success", message: "Admin password updated. Other admin sessions have been signed out." });
    } catch (error) {
      setSecurityFeedback({ type: "error", message: error.message || "Could not update the password." });
    } finally {
      setSecuritySaving(false);
    }
  }

  return <div className="dashboard-shell admin-dashboard-layout">
    <aside className={`admin-sidebar${mobileNavOpen ? " is-open" : ""}`} id="admin-navigation">
      <div className="admin-sidebar-brand"><BrandWordmark /></div>
      <nav className="admin-sidebar-nav" aria-label="Admin dashboard">
        {adminSections.map((section) => <button
          type="button"
          key={section.id}
          className={activeSection === section.id ? "is-active" : ""}
          aria-current={activeSection === section.id ? "page" : undefined}
          onClick={() => selectSection(section.id)}
        >{section.label}</button>)}
      </nav>
      <div className="admin-sidebar-footer">
        <span className="admin-sidebar-user">Signed in as {username}</span>
        <button type="button" className="admin-sidebar-signout" onClick={signOut}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M10 17l5-5-5-5" /><path d="M15 12H3" /><path d="M12 3h6a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-6" /></svg>
          Sign Out
        </button>
      </div>
    </aside>
    {mobileNavOpen && <button className="admin-sidebar-backdrop" type="button" aria-label="Close admin navigation" onClick={() => setMobileNavOpen(false)} />}
    <main className="admin-main" aria-label={`${adminSections.find((section) => section.id === activeSection)?.label} page`}>
      <header className="admin-page-header">
        <button
          type="button"
          className="admin-mobile-menu-button"
          aria-label={mobileNavOpen ? "Close admin navigation" : "Open admin navigation"}
          aria-expanded={mobileNavOpen}
          aria-controls="admin-navigation"
          onClick={() => setMobileNavOpen((open) => !open)}
        ><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M4 6h16" /><path d="M4 12h16" /><path d="M4 18h16" /></svg></button>
      </header>
      {securityPanelOpen && activeSection === "manage-password" && <section className="admin-password-panel admin-password-page" id="admin-password-panel" aria-labelledby="admin-password-heading">
      <div className="admin-password-panel-heading">
        <div><p className="atelier-kicker">Account security</p><h2 id="admin-password-heading">Manage account credentials</h2></div>
        <button type="button" className="admin-password-close" onClick={() => selectSection("add-products")} aria-label="Close credential settings"><CloseIcon fontSize="small" /></button>
      </div>
      <div className="admin-password-form">
        <div className="admin-password-field admin-password-target">
          <label htmlFor="credential-target">Choose account</label>
          <select id="credential-target" value={credentialTarget} onChange={changeCredentialTarget} disabled={securitySaving}>
            <option value="admin">Admin account</option>
            <option value="sales">Salesperson account</option>
          </select>
        </div>
        {credentialTarget === "admin" ? <form onSubmit={updateAdminPassword}>
          <div className="admin-password-fields">
            <div className="admin-password-field">
              <label htmlFor="admin-current-password">Current admin password</label>
              <span className="admin-password-input"><input id="admin-current-password" type={showCurrentPassword ? "text" : "password"} value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} autoComplete="current-password" placeholder="Enter your current password" required /><button type="button" className="admin-password-visibility" onClick={() => setShowCurrentPassword((visible) => !visible)} aria-label={showCurrentPassword ? "Hide current password" : "Show current password"} aria-pressed={showCurrentPassword}>{showCurrentPassword ? <VisibilityOffIcon aria-hidden="true" /> : <VisibilityIcon aria-hidden="true" />}</button></span>
            </div>
            <div className="admin-password-field">
              <label htmlFor="admin-new-password">New admin password</label>
              <span className="admin-password-input"><input id="admin-new-password" type={showNewPassword ? "text" : "password"} value={newPassword} onChange={(event) => setNewPassword(event.target.value)} autoComplete="new-password" placeholder="At least 8 characters" minLength={8} maxLength={128} required /><button type="button" className="admin-password-visibility" onClick={() => setShowNewPassword((visible) => !visible)} aria-label={showNewPassword ? "Hide new password" : "Show new password"} aria-pressed={showNewPassword}>{showNewPassword ? <VisibilityOffIcon aria-hidden="true" /> : <VisibilityIcon aria-hidden="true" />}</button></span>
            </div>
            <div className="admin-password-field">
              <label htmlFor="admin-confirm-password">Confirm new password</label>
              <span className="admin-password-input"><input id="admin-confirm-password" type={showConfirmPassword ? "text" : "password"} value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} autoComplete="new-password" placeholder="Re-enter your new password" minLength={8} maxLength={128} required /><button type="button" className="admin-password-visibility" onClick={() => setShowConfirmPassword((visible) => !visible)} aria-label={showConfirmPassword ? "Hide confirmation password" : "Show confirmation password"} aria-pressed={showConfirmPassword}>{showConfirmPassword ? <VisibilityOffIcon aria-hidden="true" /> : <VisibilityIcon aria-hidden="true" />}</button></span>
            </div>
          </div>
          {securityFeedback && <p className={`admin-password-feedback ${securityFeedback.type}`} role={securityFeedback.type === "error" ? "alert" : "status"}>{securityFeedback.message}</p>}
          <div className="admin-password-actions"><p>Confirm your current password to change admin access. Other admin sessions will be signed out.</p><button type="submit" disabled={securitySaving}><LockResetIcon fontSize="small" aria-hidden="true" />{securitySaving ? "Updating…" : "Update admin password"}</button></div>
        </form> : <form onSubmit={updateSalesLogin}>
          <div className="admin-password-fields admin-sales-credential-fields">
            <div className="admin-password-field">
              <label htmlFor="sales-login-username">Salesperson username</label>
              <input id="sales-login-username" type="text" value={salesUsername} onChange={(event) => setSalesUsername(event.target.value)} minLength={3} maxLength={32} pattern="[A-Za-z0-9._-]{3,32}" autoComplete="username" placeholder={salesAccessLoading ? "Loading current username…" : "Enter a sales username"} required disabled={salesAccessLoading || securitySaving} />
            </div>
            <div className="admin-password-field">
              <label htmlFor="sales-login-password">New salesperson password</label>
              <span className="admin-password-input"><input id="sales-login-password" type={showSalesPassword ? "text" : "password"} value={salesPassword} onChange={(event) => setSalesPassword(event.target.value)} minLength={8} maxLength={128} autoComplete="new-password" placeholder="Use at least 8 characters" required disabled={salesAccessLoading || securitySaving} /><button type="button" className="admin-password-visibility" onClick={() => setShowSalesPassword((visible) => !visible)} aria-label={showSalesPassword ? "Hide salesperson password" : "Show salesperson password"} aria-pressed={showSalesPassword} disabled={salesAccessLoading || securitySaving}>{showSalesPassword ? <VisibilityOffIcon aria-hidden="true" /> : <VisibilityIcon aria-hidden="true" />}</button></span>
            </div>
            <div className="admin-password-field">
              <label htmlFor="sales-login-confirm-password">Confirm new password</label>
              <span className="admin-password-input"><input id="sales-login-confirm-password" type={showSalesPasswordConfirm ? "text" : "password"} value={salesPasswordConfirm} onChange={(event) => setSalesPasswordConfirm(event.target.value)} minLength={8} maxLength={128} autoComplete="new-password" placeholder="Re-enter the password" required disabled={salesAccessLoading || securitySaving} /><button type="button" className="admin-password-visibility" onClick={() => setShowSalesPasswordConfirm((visible) => !visible)} aria-label={showSalesPasswordConfirm ? "Hide password confirmation" : "Show password confirmation"} aria-pressed={showSalesPasswordConfirm} disabled={salesAccessLoading || securitySaving}>{showSalesPasswordConfirm ? <VisibilityOffIcon aria-hidden="true" /> : <VisibilityIcon aria-hidden="true" />}</button></span>
            </div>
          </div>
          {securityFeedback && <p className={`admin-password-feedback ${securityFeedback.type}`} role={securityFeedback.type === "error" ? "alert" : "status"}>{securityFeedback.message}</p>}
          <div className="admin-password-actions"><p>Use a 3–32 character username and 8–128 character password. Updating access signs out active salesperson sessions.</p><button type="submit" disabled={salesAccessLoading || securitySaving}><LockResetIcon fontSize="small" aria-hidden="true" />{securitySaving ? "Updating…" : "Update salesperson credentials"}</button></div>
        </form>}
      </div>
    </section>}
    {message && !databaseReady && <p className="database-warning" role="alert">{message} Check DATABASE_URL in your environment and run `npx prisma db push` if the schema has not been applied.</p>}
    {activeSection === "orders" && <section className="admin-orders-panel" aria-labelledby="admin-orders-heading">
      <header className="admin-orders-heading">
        <div><p className="atelier-kicker">Store operations</p><h2 id="admin-orders-heading">Customer orders</h2></div>
        <span>{orders.length} {orders.length === 1 ? "order" : "orders"} · Refreshes every 10 seconds</span>
      </header>
      {ordersError && <p className="admin-orders-feedback is-error" role="alert">{ordersError}</p>}
      {ordersNotice && <p className="admin-orders-feedback" role="status">{ordersNotice}</p>}
      {ordersLoading && orders.length === 0 && <p className="admin-orders-empty">Loading orders…</p>}
      {!ordersLoading && !ordersError && orders.length === 0 && <p className="admin-orders-empty">No customer orders yet.</p>}
      {orders.length > 0 && <div className="admin-orders-grid">
        {orders.map((order) => (
          <article className="admin-order-card" key={order.id}>
            <header className="admin-order-card-heading">
              <div><strong>Order #{order.id.slice(0, 8).toUpperCase()}</strong><time dateTime={order.created_at}>{new Intl.DateTimeFormat("en-GH", { dateStyle: "medium", timeStyle: "short" }).format(new Date(order.created_at))}</time></div>
              <span className={`admin-order-status admin-order-status-${order.status}`}>{getOrderStatusLabel(order.status)}</span>
            </header>
            <div className="admin-order-customer">
              <strong>{order.customer_name}</strong>
              <a href={`tel:${order.phone}`}>{order.phone}</a>
              {order.customer_email && <span>{order.customer_email}</span>}
            </div>
            <ul className="admin-order-items">
              {order.items.map((item, index) => <li key={`${order.id}-${item.product_id || item.name}-${index}`}>
                <span>{item.name} <small>× {item.quantity}</small></span>
                <strong>{money.format(Number(item.line_total ?? Number(item.price) * item.quantity))}</strong>
              </li>)}
            </ul>
            <div className="admin-order-card-footer">
              <span>{order.payment_method === "momo" ? "Mobile Money" : order.payment_method.replaceAll("_", " ")}</span>
              <strong>{money.format(order.total)}</strong>
            </div>
            <div className="admin-order-status-control">
              <label htmlFor={`admin-order-payment-status-${order.id}`}>Payment status</label>
              <select
                id={`admin-order-payment-status-${order.id}`}
                value={order.payment_status}
                onChange={(event) => void updatePaymentStatus(order, event.target.value)}
                disabled={Boolean(updatingOrderIds[order.id])}
              >
                {PAYMENT_STATUS_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
              </select>
              {updatingOrderIds[order.id] && <small role="status">Saving status…</small>}
            </div>
            <details className="admin-order-delivery">
              <summary>Delivery details</summary>
              <address>{order.shipping_address}</address>
            </details>
            <div className="admin-order-status-control">
              <label htmlFor={`admin-order-status-${order.id}`}>Fulfillment status</label>
              <select
                id={`admin-order-status-${order.id}`}
                value={order.status}
                onChange={(event) => void updateOrderStatus(order, event.target.value)}
                disabled={Boolean(updatingOrderIds[order.id])}
              >
                {ORDER_STATUS_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
              </select>
              {updatingOrderIds[order.id] && <small role="status">Saving status…</small>}
            </div>
          </article>
        ))}
      </div>}
    </section>}
    {["add-products", "manage-products", "manage-categories"].includes(activeSection) && <section className={`dashboard-overview-grid admin-content-${activeSection}`} aria-label={activeSection === "add-products" ? "Add a product" : activeSection === "manage-products" ? "Manage products" : "Manage categories"}>
      <div className="dashboard-overview-left" hidden={activeSection !== "add-products"}>
      {stockRefreshError && <p className="database-warning" role="alert">Inventory could not be refreshed. The displayed stock may be out of date. {stockRefreshError}</p>}
    <section className="dashboard-grid">
      <form className="catalog-form add-product-form" onSubmit={addProduct}>
          <header className="add-product-page-heading">
            <p className="atelier-kicker">Inventory</p>
            <h2>Add a product</h2>
            <p>Add the details customers need to discover and shop this product.</p>
          </header>
          <div className="add-product-form-content">
            <section className="listing-form-section" aria-labelledby="listing-details-heading">
              <div className="listing-section-heading"><span>01</span><h3 id="listing-details-heading">Product details</h3></div>
              <label>Product name<input required maxLength={200} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder="e.g. Sneakers" /></label>
              <label>Category<select value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value })}>{categories.map((category) => <option key={category}>{category}</option>)}</select></label>
              <fieldset className="size-price-options">
                <legend>Size &amp; price options</legend>
                <p>Set a separate price for each size. Customers choose their size before adding the item to their cart.</p>
                {form.sizePrices.map((option, index) => <div className="size-price-row" key={index}>
                  <label htmlFor={`new-product-size-${index}`}>Size<input id={`new-product-size-${index}`} required maxLength={100} value={option.size} onChange={(event) => setForm((current) => ({ ...current, sizePrices: current.sizePrices.map((item, itemIndex) => itemIndex === index ? { ...item, size: event.target.value } : item) }))} placeholder={getProductSizePlaceholder(form.category)} /></label>
                  <label htmlFor={`new-product-price-${index}`}>Price (GHS)<input id={`new-product-price-${index}`} required min="0.01" max={MAX_PRODUCT_PRICE} step="0.01" type="number" value={option.price} onChange={(event) => setForm((current) => ({ ...current, sizePrices: current.sizePrices.map((item, itemIndex) => itemIndex === index ? { ...item, price: event.target.value } : item) }))} placeholder="36.00" /></label>
                  {form.sizePrices.length > 1 && <button className="size-price-remove" type="button" onClick={() => setForm((current) => ({ ...current, sizePrices: current.sizePrices.filter((_, itemIndex) => itemIndex !== index) }))} aria-label={`Remove size option ${option.size || index + 1}`}>Remove</button>}
                </div>)}
                <button className="size-price-add" type="button" onClick={() => setForm((current) => ({ ...current, sizePrices: [...current.sizePrices, { size: "", price: "" }] }))} disabled={form.sizePrices.length >= 100}>+ Add another size</button>
              </fieldset>
              <label>Stock quantity<input required type="number" min="0" max="2147483647" step="1" value={form.stockQuantity} onChange={(event) => setForm({ ...form, stockQuantity: event.target.value })} placeholder="e.g. 25" /><small>Available units across all sizes.</small></label>
              <div className="listing-image-field">
                <span className="listing-field-label">Product image <span>Required</span></span>
                <label className={`listing-image-upload${form.image ? " has-image" : ""}`}>
                  <span className="listing-image-preview" aria-hidden="true" style={form.image ? { backgroundImage: `url("${form.image}")` } : undefined}>
                    {!form.image && <svg viewBox="0 0 24 24" fill="none"><path d="M4 6.75A1.75 1.75 0 0 1 5.75 5h12.5A1.75 1.75 0 0 1 20 6.75v10.5A1.75 1.75 0 0 1 18.25 19H5.75A1.75 1.75 0 0 1 4 17.25V6.75Z" /><circle cx="9" cy="9" r="1.5" /><path d="m5 16 4-4 3 3 2-2 5 5" /></svg>}
                  </span>
                  <span className="listing-image-copy" aria-live="polite"><strong>{uploadingImage ? "Uploading image…" : form.image ? "Image ready" : "Choose a product photo"}</strong><span>JPEG, PNG, WebP, AVIF or GIF · Up to 5 MB</span></span>
                  <span className="listing-image-action">{form.image ? "Replace" : "Browse"}</span>
                  <input className="listing-image-input" type="file" accept="image/jpeg,image/png,image/webp,image/avif,image/gif" onChange={handleImageUpload} disabled={uploadingImage} aria-label="Choose product image" />
                </label>
              </div>
            </section>
            <section className="listing-form-section listing-description-section" aria-labelledby="listing-description-heading">
              <div className="listing-section-heading"><span>02</span><h3 id="listing-description-heading">Product description</h3></div>
              <label>Description <span className="listing-field-optional">Optional</span><textarea value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} placeholder="Describe the details that make this product special." /></label>
            </section>
            <button className="publish-button" type="submit" disabled={!databaseReady || uploadingImage || addingProduct}>{uploadingImage ? "Uploading image…" : addingProduct ? "Publishing…" : "Publish product"} <span aria-hidden="true">→</span></button>
          </div>
      </form>
    </section>
      </div>
      <section className={`catalog-panel${activeSection === "manage-products" ? " manage-products-panel" : activeSection === "manage-categories" ? " manage-categories-panel" : ""}`} hidden={activeSection === "add-products"}>
        <div className="panel-heading" hidden={activeSection !== "manage-products" && activeSection !== "manage-categories"}>
          <div>
            <p className="atelier-kicker">{activeSection === "manage-products" ? "Live catalogue" : "Store setup"}</p>
            <h2>{activeSection === "manage-products" ? "Products" : "Categories"}</h2>
          </div>
          <span className="product-count">{activeSection === "manage-products" ? databaseReady ? `${products.length} live` : "Database unavailable" : `${categories.length} total`}</span>
        </div>
        <form className="category-create-form" onSubmit={addCategory} hidden={activeSection !== "manage-categories"}>
          <label htmlFor="admin-new-category">Add a category</label>
          <div className="category-create-controls">
            <input id="admin-new-category" maxLength={50} required value={categoryDraft} onChange={(event) => setCategoryDraft(event.target.value)} placeholder="e.g. Accessories" />
            <button type="submit" disabled={!databaseReady || categorySaving || Boolean(categoryRemoving)}>{categorySaving ? "Adding…" : "Add"}</button>
          </div>
          <p>Categories appear in product listings and storefront filters. Add a removed category again to restore it.</p>
        </form>
        <section className="category-management" aria-labelledby="category-management-heading" hidden={activeSection !== "manage-categories"}>
          <header className="category-management-heading">
            <div>
              <div><h3 id="category-management-heading">Manage categories</h3><span className="category-management-count">{categories.length} total</span></div>
            <p>Remove any category. If it has products, choose where to move them first.</p>
            </div>
            {!databaseReady && <button className="category-retry-button" type="button" onClick={() => { setCatalogueLoading(true); setCatalogueRetryKey((current) => current + 1); }} disabled={catalogueLoading}>{catalogueLoading ? "Checking database…" : "Retry connection"}</button>}
          </header>
          <ul className="category-management-list">
            {categories.map((category) => {
              const categoryKey = category.toLowerCase();
              const isDefault = productCategories.some((item) => item.toLowerCase() === categoryKey);
              const productCount = products.filter((product) => product.category.toLowerCase() === categoryKey).length;
              const isRemoving = categoryRemoving === category;
              const status = isDefault
                ? productCount ? `Default · ${productCount} ${productCount === 1 ? "product" : "products"}` : "Default"
                : productCount ? `${productCount} ${productCount === 1 ? "product" : "products"}` : "Custom";
              return <li className="category-management-item" key={category}>
                <div className="category-management-copy">
                  <span className="category-management-name">{category}</span>
                  <span className={`category-management-status${isDefault ? " default" : productCount ? " in-use" : ""}`}>{status}</span>
                </div>
                <button
                  className="category-remove-button"
                  type="button"
                  onClick={() => requestCategoryRemoval(category)}
                  disabled={!databaseReady || categorySaving || Boolean(categoryRemoving)}
                  aria-label={`Remove ${category} category`}
                  title={productCount ? `Move ${productCount} ${productCount === 1 ? "product" : "products"} and remove ${category}` : `Remove ${category}`}
                >
                  {isRemoving ? "…" : <DeleteOutlineIcon fontSize="small" />}
                </button>
              </li>;
            })}
          </ul>
        </section>
        {categoryRemoval && activeSection === "manage-categories" && (() => {
          const categoryKey = categoryRemoval.name.toLowerCase();
          const productsToMove = products.filter((product) => product.category.toLowerCase() === categoryKey);
          const destinationCategories = categories.filter((category) => category.toLowerCase() !== categoryKey);
          return <div className="category-removal-backdrop">
            <section
              className="category-removal-dialog"
              role="dialog"
              aria-modal="true"
              aria-labelledby="category-removal-title"
              aria-describedby="category-removal-description"
            >
              <div className="category-removal-heading">
                <h3 id="category-removal-title">Remove {categoryRemoval.name}?</h3>
                <button
                  type="button"
                  className="category-removal-close"
                  aria-label="Close category removal"
                  onClick={() => setCategoryRemoval(null)}
                  disabled={Boolean(categoryRemoving)}
                >×</button>
              </div>
              <p id="category-removal-description">
                {productsToMove.length > 0
                  ? `${productsToMove.length} ${productsToMove.length === 1 ? "product is" : "products are"} currently in this category. Choose where to move ${productsToMove.length === 1 ? "it" : "them"} before removing the category.`
                  : "This category has no products and will be removed from the storefront filters."}
              </p>
              {productsToMove.length > 0 && <label className="category-removal-label" htmlFor="category-removal-destination">Move products to</label>}
              {productsToMove.length > 0 && <select
                id="category-removal-destination"
                className="category-removal-select"
                value={categoryRemoval.replacementCategory}
                onChange={(event) => setCategoryRemoval((current) => current
                  ? { ...current, replacementCategory: event.target.value }
                  : current)}
              >
                {destinationCategories.map((category) => <option key={category} value={category}>{category}</option>)}
              </select>}
              <div className="category-removal-actions">
                <button type="button" onClick={() => setCategoryRemoval(null)} disabled={Boolean(categoryRemoving)}>Cancel</button>
                <button
                  type="button"
                  className="confirm"
                  onClick={removeCategory}
                  disabled={Boolean(categoryRemoving) || (productsToMove.length > 0 && !categoryRemoval.replacementCategory)}
                >
                  {categoryRemoving ? "Removing…" : productsToMove.length > 0 ? "Move products & remove" : "Remove category"}
                </button>
              </div>
            </section>
          </div>;
        })()}
        <div className="catalog-list" id="catalog-dropdown-content" hidden={activeSection !== "manage-products"}>{products.map((product) => {
            const isEditing = editingProductId === product.id;
            return <article key={product.id} className={`catalog-item${isEditing ? " is-editing" : ""}`}>
            <div className="catalog-item-overview">
              <span className="catalog-image" style={{ backgroundImage: `url(${product.image})` }} />
              <div className="catalog-item-details">
                <h3>{product.name}</h3>
                <p>{product.category} <i>·</i> {product.size}</p>
                <div className="catalog-item-meta"><strong>{product.sizePrices?.length > 1 ? "From " : ""}{money.format(Number(product.price))}</strong><small>{product.stockQuantity} {product.stockQuantity === 1 ? "item" : "items"} in stock</small></div>
              </div>
              <div className="catalog-item-actions">
                <button
                  className="catalog-edit-toggle"
                  type="button"
                  aria-expanded={isEditing}
                  onClick={() => setEditingProductId((current) => current === product.id ? null : product.id)}
                >{isEditing ? "Close" : "Edit"}</button>
                <button className="catalog-remove-button" type="button" onClick={() => deleteProduct(product)} aria-label={`Remove ${product.name}`}>Remove</button>
              </div>
            </div>
            {isEditing && <div className="catalog-editors" id={`catalog-editors-${product.id}`}>
              <div className="catalog-category-editor"><label htmlFor={`category-${product.id}`}>Category</label><select id={`category-${product.id}`} aria-label={`Category for ${product.name}`} value={productCategoryDrafts[product.id] ?? product.category} onChange={(event) => setProductCategoryDrafts((current) => ({ ...current, [product.id]: event.target.value }))}>{categories.map((category) => <option key={category}>{category}</option>)}</select></div>
              <div className="catalog-name-editor"><label htmlFor={`name-${product.id}`}>Product name</label><div><input id={`name-${product.id}`} aria-label={`Name for ${product.name}`} maxLength={200} value={nameDrafts[product.id] ?? product.name} onChange={(event) => setNameDrafts((current) => ({ ...current, [product.id]: event.target.value }))} /></div></div>
              {Array.isArray(product.sizePrices) && product.sizePrices.length > 1
                ? <div className="catalog-size-prices"><span>Size prices</span>{product.sizePrices.map((option, index) => <label className="catalog-size-price-editor" key={option.size} htmlFor={`price-${product.id}-${index}`}>{option.size} (GHS)<input id={`price-${product.id}-${index}`} aria-label={`Price for ${product.name}, size ${option.size}, in Ghana cedis`} type="number" min="0.01" max={MAX_PRODUCT_PRICE} step="0.01" value={sizePriceDrafts[product.id]?.[index] ?? String(option.price)} onChange={(event) => setSizePriceDrafts((current) => {
                  const drafts = current[product.id] ?? product.sizePrices.map((sizePrice) => String(sizePrice.price));
                  return { ...current, [product.id]: drafts.map((value, priceIndex) => priceIndex === index ? event.target.value : value) };
                })} /></label>)}</div>
                : <div className="catalog-price-editor"><label htmlFor={`price-${product.id}`}>Price (GHS)</label><div><input id={`price-${product.id}`} aria-label={`Price for ${product.name} in Ghana cedis`} type="number" min="0.01" step="0.01" required value={priceDrafts[product.id] ?? String(product.price)} onChange={(event) => setPriceDrafts((current) => ({ ...current, [product.id]: event.target.value }))} /></div></div>}
              <div className="catalog-stock-editor"><label htmlFor={`stock-${product.id}`}>Stock quantity</label><input id={`stock-${product.id}`} aria-label={`Stock quantity for ${product.name}`} type="number" min="0" max="2147483647" step="1" required value={stockDrafts[product.id] ?? String(product.stockQuantity)} onChange={(event) => setStockDrafts((current) => ({ ...current, [product.id]: event.target.value }))} /></div>
              <button className="catalog-save-button" type="button" onClick={() => saveProduct(product)} disabled={Boolean(savingProductIds[product.id])}>{savingProductIds[product.id] ? "Saving…" : "Save changes"}</button>
            </div>}
          </article>;
          })}</div>
      </section>
    </section>}
    {activeSection === "sales-dashboard" && <SalesDashboard username={username} readOnly embedded />}
    {message && databaseReady && <div className="admin-toast" role="status">✓ {message}</div>}
    </main>
  </div>;
}
