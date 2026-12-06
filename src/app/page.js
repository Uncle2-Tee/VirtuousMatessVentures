"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import AddIcon from "@mui/icons-material/Add";
import ArrowForwardIcon from "@mui/icons-material/ArrowForward";
import CheckIcon from "@mui/icons-material/Check";
import CloseIcon from "@mui/icons-material/Close";
import CreditCardIcon from "@mui/icons-material/CreditCardOutlined";
import FavoriteIcon from "@mui/icons-material/FavoriteBorder";
import FavoriteRoundedIcon from "@mui/icons-material/Favorite";
import HomeRoundedIcon from "@mui/icons-material/HomeRounded";
import HelpIcon from "@mui/icons-material/HelpOutlineOutlined";
import InfoOutlinedIcon from "@mui/icons-material/InfoOutlined";
import LocationIcon from "@mui/icons-material/LocationOnOutlined";
import LogoutIcon from "@mui/icons-material/LogoutOutlined";
import PersonIcon from "@mui/icons-material/PersonOutlineOutlined";
import ReceiptIcon from "@mui/icons-material/ReceiptLongOutlined";
import RemoveIcon from "@mui/icons-material/Remove";
import SearchIcon from "@mui/icons-material/Search";
import SettingsIcon from "@mui/icons-material/SettingsOutlined";
import ShieldIcon from "@mui/icons-material/VerifiedUserOutlined";
import ShoppingBagIcon from "@mui/icons-material/ShoppingBagOutlined";
import StorefrontOutlinedIcon from "@mui/icons-material/StorefrontOutlined";
import StarIcon from "@mui/icons-material/StarRounded";
import WhatsAppIcon from "@mui/icons-material/WhatsApp";
import { initialProducts, productCategories } from "../lib/catalog";
import { permanentHomepageBackground, permanentHomepageBackgroundContinuation } from "../lib/homepage-images";
import { DELIVERY_FEE } from "../lib/pricing";
import CustomerAccount from "./components/customer-account";
import BrandWordmark from "./components/brand-wordmark";
import { getCustomerSession } from "../lib/customer-auth-client";
import { notifyProductCatalogUpdate, subscribeToProductCatalogUpdates } from "../lib/product-catalog-updates";
import { publishCustomerSession, subscribeToCustomerSession } from "../lib/customer-session";
import { whatsappHref } from "../lib/contact";
import { getPriceForProductSize, getProductSizePrices } from "../lib/products";

const guestCartStorageKey = "sabbybestcollection:guest-cart";
const momoPaymentNumber = "0242010140";
const money = new Intl.NumberFormat("en-GH", { style: "currency", currency: "GHS", minimumFractionDigits: 2 });
const accountSections = [
  { id: "profile", label: "My Profile", icon: "user" },
  { id: "orders", label: "My Orders", icon: "orders" },
  { id: "wishlist", label: "Wishlist", icon: "heart" },
  { id: "cart", label: "Cart", icon: "bag" },
  { id: "addresses", label: "Delivery Addresses", icon: "location" },
  { id: "settings", label: "Settings", icon: "settings" },
  { id: "support", label: "Help & Support", icon: "help" },
];
const iconComponents = { bag: ShoppingBagIcon, search: SearchIcon, shop: StorefrontOutlinedIcon, arrow: ArrowForwardIcon, close: CloseIcon, plus: AddIcon, minus: RemoveIcon, check: CheckIcon, shield: ShieldIcon, user: PersonIcon, home: HomeRoundedIcon, info: InfoOutlinedIcon, orders: ReceiptIcon, heart: FavoriteIcon, favorite: FavoriteRoundedIcon, star: StarIcon, location: LocationIcon, payment: CreditCardIcon, settings: SettingsIcon, help: HelpIcon, logout: LogoutIcon };

function cartLineKey(item) {
  return JSON.stringify([item.id, item.size || ""]);
}

function Icon({ name, size = 20 }) {
  const IconComponent = iconComponents[name] || HelpIcon;
  return <IconComponent sx={{ fontSize: size }} aria-hidden="true" focusable="false" />;
}

function ProductCard({ product, onAdd, onPreview, isWishlisted, onToggleWishlist }) {
  const outOfStock = Number.isInteger(product.stockQuantity) && product.stockQuantity <= 0;
  const options = getProductSizePrices(product);
  const prices = options.map((option) => Number(option.price));
  const minPrice = Math.min(...prices);
  const maxPrice = Math.max(...prices);
  return <article className="product-card"><div className="product-card-visual"><button className="product-image" onClick={() => onPreview(product)} aria-label={`View ${product.name}`}><span className="product-photo" style={{ backgroundImage: `url(${product.image})` }} />{product.badge && <span className="product-badge">{product.badge}</span>}<span className="quick-add">Quick view <Icon name="arrow" size={15} /></span></button><button className={`wishlist-toggle${isWishlisted ? " active" : ""}`} onClick={() => onToggleWishlist(product)} aria-label={isWishlisted ? `Remove ${product.name} from wishlist` : `Add ${product.name} to wishlist`} aria-pressed={isWishlisted}><Icon name={isWishlisted ? "favorite" : "heart"} size={19} /></button></div><div className="product-info"><div><p className="eyebrow product-card-meta"><span>{product.category}</span></p><h3>{product.name}</h3></div><p className="product-price">{minPrice === maxPrice ? money.format(minPrice) : <>From {money.format(minPrice)}</>}</p></div><button className="add-to-cart-button" onClick={() => onAdd(product)} disabled={outOfStock}>{outOfStock ? "Out of stock" : <>{options.length > 1 ? "Choose size" : "Add to cart"} <Icon name={options.length > 1 ? "arrow" : "plus"} size={16} /></>}</button></article>;
}

function AccountEmptyState({ title, message, action, onAction }) {
  return <div className="account-empty"><p className="eyebrow">Account</p><h2>{title}</h2><p>{message}</p>{action && <button className="account-text-action" onClick={onAction}>{action} <Icon name="arrow" size={15} /></button>}</div>;
}

export default function Home() {
  const [products, setProducts] = useState(initialProducts);
  const [availableCategories, setAvailableCategories] = useState(productCategories);
  const [cart, setCart] = useState([]);
  const [cartHydrated, setCartHydrated] = useState(false);
  const [wishlist, setWishlist] = useState([]);
  const [activeCategory, setActiveCategory] = useState("All");
  const [search, setSearch] = useState("");
  const [catalogSearchOpen, setCatalogSearchOpen] = useState(false);
  const catalogSearchInput = useRef(null);
  const [isCartOpen, setCartOpen] = useState(false);
  const [activeView, setActiveView] = useState("home");
  const [activeAccountSection, setActiveAccountSection] = useState("orders");
  const [mobileAccountSectionOpen, setMobileAccountSectionOpen] = useState(false);
  const [customerSession, setCustomerSession] = useState(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [ordersVersion, setOrdersVersion] = useState(0);
  const [productDetail, setProductDetail] = useState(null);
  const [showCheckout, setShowCheckout] = useState(false);
  const [checkoutPendingAuth, setCheckoutPendingAuth] = useState(false);
  const [checkoutDetails, setCheckoutDetails] = useState({ customerName: null, customerEmail: "", phone: "", shippingAddress: "", city: "" });
  const [checkoutError, setCheckoutError] = useState("");
  const [momoNumberCopied, setMomoNumberCopied] = useState(false);
  const momoCopiedTimerRef = useRef(null);
  const [orderSubmitting, setOrderSubmitting] = useState(false);
  const [placedOrderId, setPlacedOrderId] = useState("");
  const [selectedProductSize, setSelectedProductSize] = useState("");
  const [toast, setToast] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [customerStoreOwnerId, setCustomerStoreOwnerId] = useState(null);
  const customerStoreOwnerRef = useRef(customerStoreOwnerId);
  const cartRef = useRef(cart);
  const wishlistRef = useRef(wishlist);
  const customerStoreSaveQueue = useRef(Promise.resolve());

  useEffect(() => {
    cartRef.current = cart;
    wishlistRef.current = wishlist;
    customerStoreOwnerRef.current = customerStoreOwnerId;
  }, [cart, wishlist, customerStoreOwnerId]);
  useEffect(() => {
    const readyTimer = window.setTimeout(() => setLoaded(true), 0);
    return () => window.clearTimeout(readyTimer);
  }, []);
  useEffect(() => () => {
    if (momoCopiedTimerRef.current !== null) window.clearTimeout(momoCopiedTimerRef.current);
  }, []);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const savedCart = JSON.parse(window.localStorage.getItem(guestCartStorageKey) || "[]");
        if (Array.isArray(savedCart)) {
          const validCart = savedCart.filter((item) => item
            && typeof item.id === "string"
            && Number.isFinite(item.price)
            && Number.isInteger(item.quantity)
            && item.quantity >= 1
            && item.quantity <= 20);
          setCart(validCart.slice(0, 20));
        }
      } catch (error) {
        console.error("Could not restore the cart:", error);
      } finally {
        setCartHydrated(true);
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);
  useEffect(() => {
    if (!cartHydrated) return;
    try {
      window.localStorage.setItem(guestCartStorageKey, JSON.stringify(cart));
    } catch (error) {
      console.error("Could not save the cart:", error);
    }
  }, [cart, cartHydrated]);
  useEffect(() => {
    if (!loaded || !authChecked) return undefined;
    const userId = customerSession?.user?.id;
    if (!userId) {
      if (customerStoreOwnerRef.current) {
        setCart([]);
        setWishlist([]);
        setCustomerStoreOwnerId(null);
      }
      return undefined;
    }
    let cancelled = false;
    fetch("/api/customer/store", {
      cache: "no-store",
    })
      .then(async (response) => {
        const body = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(body.error || "Could not load your saved cart and wishlist.");
        return body;
      })
      .then(({ cart: savedCart, wishlist: savedWishlist }) => {
        if (cancelled || !Array.isArray(savedCart) || !Array.isArray(savedWishlist)) return;
        const mergedCart = new Map(cartRef.current.map((item) => [cartLineKey(item), item]));
        savedCart.forEach((item) => {
          const current = mergedCart.get(cartLineKey(item));
          mergedCart.set(cartLineKey(item), { ...current, ...item, quantity: Math.max(current?.quantity || 0, item.quantity) });
        });
        setCart([...mergedCart.values()]);
        setWishlist([...new Set([...wishlistRef.current, ...savedWishlist])]);
        setCustomerStoreOwnerId(userId);
      })
      .catch((error) => {
        if (!cancelled) setToast(error.message || "Could not load your saved cart and wishlist.");
      });
    return () => { cancelled = true; };
  }, [loaded, authChecked, customerSession]);
  useEffect(() => {
    const userId = customerSession?.user?.id;
    if (!loaded || !authChecked || !userId || customerStoreOwnerId !== userId) return undefined;
    const timer = window.setTimeout(() => {
      customerStoreSaveQueue.current = customerStoreSaveQueue.current
        .catch(() => {})
        .then(async () => {
          const response = await fetch("/api/customer/store", {
            method: "PUT",
            headers: {
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              cart: cart.map((item) => ({ productId: item.id, size: item.size, quantity: item.quantity })),
              wishlist,
            }),
          });
          const body = await response.json().catch(() => ({}));
          if (!response.ok) throw new Error(body.error || "Could not save your cart and wishlist.");
        })
        .catch((error) => setToast(error.message || "Could not save your cart and wishlist."));
    }, 300);
    return () => window.clearTimeout(timer);
  }, [cart, wishlist, loaded, authChecked, customerSession, customerStoreOwnerId]);
  useEffect(() => {
    if (!mobileAccountSectionOpen || !window.matchMedia("(max-width: 760px)").matches) return undefined;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previousOverflow; };
  }, [mobileAccountSectionOpen]);
  useEffect(() => {
    if (!authChecked) return undefined;
    let cancelled = false;
    let requestInFlight = false;
    let reportedProductsError = false;
    async function refreshProducts() {
      if (cancelled || requestInFlight || document.visibilityState === "hidden") return;
      requestInFlight = true;
      try {
        const response = await fetch("/api/products", { cache: "no-store" });
        const body = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(body.error || "Shared products are unavailable.");
        if (!Array.isArray(body.products)) throw new Error("The product catalogue response is invalid.");
        if (!Array.isArray(body.categories)) throw new Error("The product categories response is invalid.");
        if (cancelled) return;
        reportedProductsError = false;
        setProducts((current) => JSON.stringify(current) === JSON.stringify(body.products) ? current : body.products);
        setAvailableCategories((current) => JSON.stringify(current) === JSON.stringify(body.categories) ? current : body.categories);
        const productsById = new Map(body.products.map((product) => [product.id, product]));
        setCart((current) => {
          const remainingStock = new Map(body.products.map((product) => [product.id, product.stockQuantity]));
          const updated = current.flatMap((item) => {
            const product = productsById.get(item.id);
            if (!product) return [];
            const size = item.size || product.size;
            const price = getPriceForProductSize(product, size);
            const available = remainingStock.get(item.id);
            const quantity = Number.isInteger(available) ? Math.min(item.quantity, Math.max(available, 0), 20) : item.quantity;
            if (price === null || quantity < 1) return [];
            if (Number.isInteger(available)) remainingStock.set(item.id, available - quantity);
            return [{ ...item, ...product, size, price, quantity }];
          });
          return JSON.stringify(current) === JSON.stringify(updated) ? current : updated;
        });
      } catch (error) {
        if (!cancelled && !reportedProductsError) {
          reportedProductsError = true;
          console.warn("Could not refresh the product catalogue:", error);
          setToast(error.message || "Shared catalogue unavailable; showing sample products.");
        }
      } finally {
        requestInFlight = false;
      }
    }
    const refreshWhenVisible = () => { if (document.visibilityState === "visible") void refreshProducts(); };
    const unsubscribeFromProductUpdates = subscribeToProductCatalogUpdates(refreshWhenVisible);
    void refreshProducts();
    const interval = window.setInterval(refreshWhenVisible, 30000);
    window.addEventListener("focus", refreshWhenVisible);
    document.addEventListener("visibilitychange", refreshWhenVisible);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
      window.removeEventListener("focus", refreshWhenVisible);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
      unsubscribeFromProductUpdates();
    };
  }, [authChecked]);
  useEffect(() => {
    let mounted = true;
    let receivedAuthEvent = false;
    getCustomerSession().then((session) => {
      if (!mounted || receivedAuthEvent) return;
      setCustomerSession(session);
      setAuthChecked(true);
    }).catch((error) => {
      if (!mounted || receivedAuthEvent) return;
      console.error("Could not load the customer session:", error);
      setCustomerSession(null);
      setAuthChecked(true);
    });
    const unsubscribe = subscribeToCustomerSession((session) => {
      receivedAuthEvent = true;
      setCustomerSession(session);
      setAuthChecked(true);
    });
    return () => {
      mounted = false;
      unsubscribe();
    };
  }, []);
  const retryCustomerSessionCheck = useCallback(async () => {
    setAuthChecked(false);
    try {
      setCustomerSession(await getCustomerSession());
    } catch (error) {
      console.error("Could not restore the customer session:", error);
    } finally {
      setAuthChecked(true);
    }
  }, []);
  useEffect(() => { if (!toast) return; const timer = window.setTimeout(() => setToast(""), 2800); return () => window.clearTimeout(timer); }, [toast]);
  const handleSignInSuccess = useCallback((session) => {
    window.history.replaceState({}, "", "/?view=account");
    setActiveView("account");
    if (checkoutPendingAuth) {
      setCheckoutDetails((current) => ({
        ...current,
        customerName: current.customerName ?? session?.user?.user_metadata?.full_name ?? "",
        phone: current.phone || session?.user?.phone || "",
        shippingAddress: current.shippingAddress || session?.user?.delivery_address || "",
        city: current.city || session?.user?.delivery_city || "",
      }));
      setCheckoutPendingAuth(false);
      setCheckoutError("");
      setShowCheckout(true);
    }
  }, [checkoutPendingAuth]);
  const handleAccountUpdated = useCallback((user) => {
    setCustomerSession((current) => current ? { ...current, user } : current);
  }, []);
  useEffect(() => {
    const validViews = new Set(["home", "shop", "categories", "about", "account", "wishlist"]);
    const syncViewFromUrl = () => {
      const nextView = new URLSearchParams(window.location.search).get("view") || "home";
      setActiveView(validViews.has(nextView) ? nextView : "home");
      setCatalogSearchOpen(false);
      if (nextView === "shop" || nextView === "categories") setActiveCategory("All");
    };
    const timer = window.setTimeout(syncViewFromUrl, 0);
    window.addEventListener("popstate", syncViewFromUrl);
    return () => { window.clearTimeout(timer); window.removeEventListener("popstate", syncViewFromUrl); };
  }, []);
  useEffect(() => {
    if (catalogSearchOpen) catalogSearchInput.current?.focus();
  }, [catalogSearchOpen]);

  const filteredProducts = useMemo(() => products.filter((product) => { const matchesCategory = activeCategory === "All" || product.category === activeCategory; const term = search.trim().toLowerCase(); return matchesCategory && (!term || `${product.name} ${product.category}`.toLowerCase().includes(term)); }), [products, activeCategory, search]);
  const featuredProduct = products[0] || initialProducts[0];
  const supportingProduct = products[1] || featuredProduct;
  const cartCount = cart.reduce((sum, item) => sum + item.quantity, 0);
  const wishlistProducts = products.filter((product) => wishlist.includes(product.id));
  const subtotal = cart.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const shipping = DELIVERY_FEE;
  const openProductDetail = (product) => {
    setSelectedProductSize(getProductSizePrices(product)[0]?.size || product.size);
    setProductDetail(product);
  };
  const addToCart = (product, requestedSize) => {
    if (getProductSizePrices(product).length > 1 && !requestedSize) {
      openProductDetail(product);
      return;
    }
    const size = requestedSize || getProductSizePrices(product)[0]?.size || product.size;
    const price = getPriceForProductSize(product, size);
    if (price === null) {
      setToast("That size is no longer available. Refresh the product and try again.");
      return;
    }
    const stockLimited = Number.isInteger(product.stockQuantity);
    const productQuantityInCart = cart.filter((item) => item.id === product.id).reduce((total, item) => total + item.quantity, 0);
    const availableQuantity = stockLimited ? Math.min(product.stockQuantity, 20) : 20;
    if (availableQuantity <= 0 || productQuantityInCart >= availableQuantity) {
      setToast(availableQuantity <= 0
        ? `${product.name} is out of stock.`
        : availableQuantity === 20 && (!stockLimited || product.stockQuantity > 20)
          ? "You can add up to 20 of each product."
          : "This product has reached the available quantity.");
      return;
    }
    setCart((current) => {
      const found = current.find((item) => item.id === product.id && item.size === size);
      return found ? current.map((item) => item.id === product.id && item.size === size ? { ...item, quantity: item.quantity + 1 } : item) : [...current, { ...product, size, price, quantity: 1 }];
    });
    setToast(`${product.name} · ${size} added to your cart`);
  };
  const toggleWishlist = (product) => {
    const isWishlisted = wishlist.includes(product.id);
    setWishlist((current) => isWishlisted ? current.filter((id) => id !== product.id) : [...current, product.id]);
    setToast(isWishlisted ? `${product.name} removed from your wishlist` : `${product.name} saved to your wishlist`);
  };
  const removeFromWishlist = (product) => {
    setWishlist((current) => current.filter((id) => id !== product.id));
    setToast(`${product.name} removed from your wishlist`);
  };
  const updateQuantity = (id, size, delta) => {
    const item = cart.find((cartItem) => cartItem.id === id && cartItem.size === size);
    const productQuantityInCart = cart.filter((cartItem) => cartItem.id === id).reduce((total, cartItem) => total + cartItem.quantity, 0);
    const availableQuantity = Number.isInteger(item?.stockQuantity) ? Math.min(item.stockQuantity, 20) : 20;
    if (delta > 0 && item && productQuantityInCart >= availableQuantity) {
      setToast(availableQuantity === 20 && (!Number.isInteger(item.stockQuantity) || item.stockQuantity > 20)
        ? "You can add up to 20 of each product."
        : "This product has reached the available quantity.");
      return;
    }
    setCart((current) => current.reduce((next, cartItem) => {
      if (cartItem.id !== id || cartItem.size !== size) return [...next, cartItem];
      const quantity = cartItem.quantity + delta;
      return quantity > 0 ? [...next, { ...cartItem, quantity }] : next;
    }, []));
  };
  const navigateTo = (view) => {
    const url = view === "home" ? "/" : `/?view=${view}`;
    window.history.pushState({}, "", url);
    setCatalogSearchOpen(false);
    if (view === "account") void retryCustomerSessionCheck();
    if (view === "shop" || view === "categories") setActiveCategory("All");
    setActiveView(view);
    if (view !== "account") setCheckoutPendingAuth(false);
    if (view !== "account") setMobileAccountSectionOpen(false);
    if (view === "account") window.scrollTo(0, 0);
    else window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const openWishlist = () => {
    setActiveAccountSection("wishlist");
    navigateTo("wishlist");
  };
  const selectAccountSection = (sectionId) => {
    if (sectionId === "cart") { setCartOpen(true); return; }
    if (sectionId === "logout") return;
    setActiveAccountSection(sectionId);
    setMobileAccountSectionOpen(true);
  };
  const openCheckout = () => {
    setCheckoutError("");
    setMomoNumberCopied(false);
    setPlacedOrderId("");
    if (customerSession?.user?.id) {
      setCheckoutDetails((current) => ({
        ...current,
        customerName: current.customerName ?? customerSession.user.user_metadata?.full_name ?? "",
        phone: current.phone || customerSession.user.phone || "",
        shippingAddress: current.shippingAddress || customerSession.user.delivery_address || "",
        city: current.city || customerSession.user.delivery_city || "",
      }));
    }
    setCartOpen(false);
    setCheckoutError("");
    setShowCheckout(true);
  };
  const completeCheckout = async (event) => {
    event.preventDefault();
    if (!customerSession?.user?.id) {
      setShowCheckout(false);
      setCartOpen(false);
      setCheckoutPendingAuth(true);
      setToast("Sign in or create an account to continue checkout.");
      navigateTo("account");
      return;
    }
    setOrderSubmitting(true);
    setCheckoutError("");
    setMomoNumberCopied(false);
    try {
      const response = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: cart.map((item) => ({ productId: item.id, size: item.size, quantity: item.quantity })),
          customerName: checkoutDetails.customerName ?? customerSession?.user?.user_metadata?.full_name ?? "",
          customerEmail: checkoutDetails.customerEmail || customerSession?.user?.email || "",
          phone: checkoutDetails.phone,
          shippingAddress: checkoutDetails.shippingAddress,
          city: checkoutDetails.city,
        }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error || "Could not place your order.");
      if (typeof body.orderId !== "string") throw new Error("The order confirmation was incomplete. Please check My Orders before retrying.");
      setPlacedOrderId(body.orderId);
      notifyProductCatalogUpdate();
      setCart([]);
      setOrdersVersion((version) => version + 1);
    } catch (error) {
      setCheckoutError(error.message || "Could not place the order.");
    } finally {
      setOrderSubmitting(false);
    }
  };
  const copyMomoPaymentNumber = async () => {
    setCheckoutError("");
    setMomoNumberCopied(false);
    if (momoCopiedTimerRef.current !== null) {
      window.clearTimeout(momoCopiedTimerRef.current);
      momoCopiedTimerRef.current = null;
    }
    try {
      let copied = false;
      if (navigator.clipboard?.writeText) {
        try {
          await navigator.clipboard.writeText(momoPaymentNumber);
          copied = true;
        } catch {
          copied = false;
        }
      }
      if (!copied) {
        const input = document.createElement("textarea");
        input.value = momoPaymentNumber;
        input.setAttribute("readonly", "");
        input.style.position = "fixed";
        input.style.opacity = "0";
        document.body.appendChild(input);
        input.focus();
        input.select();
        try {
          copied = document.execCommand("copy");
        } finally {
          input.remove();
        }
      }
      if (!copied) throw new Error("Clipboard copy failed.");
    } catch {
      setCheckoutError("Could not copy the payment number. Allow clipboard access and try again.");
      return;
    }
    setMomoNumberCopied(true);
    momoCopiedTimerRef.current = window.setTimeout(() => {
      setMomoNumberCopied(false);
      momoCopiedTimerRef.current = null;
    }, 2000);
  };
  const saveDeliveryDetails = async (deliveryAddress, deliveryCity) => {
    if (!customerSession?.user?.id) return;
    try {
      const response = await fetch("/api/customer/account", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ deliveryAddress, deliveryCity }),
      });
      const body = await response.json().catch(() => ({}));
      if (response.status === 401) {
        setCustomerSession(null);
        setCheckoutError("Your sign-in session expired. Please sign in again before placing your order.");
        return;
      }
      if (!response.ok) throw new Error(body.error || "Could not save delivery details.");
      setCustomerSession((current) => current ? { ...current, user: body.user } : current);
    } catch (error) {
      console.error("Could not save delivery details:", error);
    }
  };

  const customerAccount = <CustomerAccount key={customerSession?.user?.id || "signed-out"} session={customerSession} authChecked={authChecked} onSignInSuccess={handleSignInSuccess} onAccountUpdated={handleAccountUpdated} activeSection={activeAccountSection} onSelectSection={selectAccountSection} onBackToSections={() => setMobileAccountSectionOpen(false)} mobileSectionOpen={mobileAccountSectionOpen} wishlistProducts={wishlistProducts} onAddToCart={addToCart} onRemoveFromWishlist={removeFromWishlist} onOpenCart={() => setCartOpen(true)} cartCount={cartCount} refreshKey={ordersVersion} />;

  return <main className={`page-view page-${activeView}${mobileAccountSectionOpen ? " mobile-account-section-open" : ""}${isCartOpen ? " cart-open" : ""}${showCheckout ? " checkout-open" : ""}`}>
    <header className="site-header"><button className="brand brand-mark" type="button" onClick={() => navigateTo("home")} aria-label="Virtuous Matess Ventures home"><BrandWordmark /></button><nav className="main-nav" aria-label="Main navigation"><button className={activeView === "home" ? "active" : ""} onClick={() => navigateTo("home")}>Home</button><button className={activeView === "shop" ? "active" : ""} onClick={() => navigateTo("shop")}>Shop</button><button className={activeView === "categories" ? "active" : ""} onClick={() => navigateTo("categories")}>Categories</button><button className={activeView === "about" ? "active" : ""} onClick={() => navigateTo("about")}>About</button></nav><div className="header-actions">{(activeView === "shop" || activeView === "categories") && <button className="icon-button catalog-search-toggle" type="button" onClick={() => setCatalogSearchOpen((open) => !open)} aria-label={catalogSearchOpen ? "Close product search" : "Search products"} aria-expanded={catalogSearchOpen}><Icon name="search" size={19} /></button>}<button className="icon-button mobile-wishlist-toggle" onClick={openWishlist} aria-label={`Wishlist, ${wishlistProducts.length} saved items`}><Icon name="heart" /></button><button className="icon-button account-toggle" onClick={() => navigateTo("account")} aria-label="Account"><Icon name="user" /></button><button className="bag-button" onClick={() => setCartOpen(true)} aria-label={`Open cart, ${cartCount} items`}><Icon name="bag" /><b>{cartCount}</b></button></div>{catalogSearchOpen && (activeView === "shop" || activeView === "categories") && <div className="catalog-search-popover"><Icon name="search" size={18} /><input ref={catalogSearchInput} id="catalog-search" type="search" aria-label="Search products by name or category" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search products" /><button type="button" onClick={() => setCatalogSearchOpen(false)} aria-label="Close product search"><Icon name="close" size={18} /></button></div>}</header>
    <nav className="mobile-bottom-nav" aria-label="Quick navigation"><button className={activeView === "home" ? "active" : ""} onClick={() => navigateTo("home")} aria-current={activeView === "home" ? "page" : undefined}><Icon name="home" size={20} /><span>Home</span></button><button className={activeView === "shop" ? "active" : ""} onClick={() => navigateTo("shop")} aria-current={activeView === "shop" ? "page" : undefined}><Icon name="shop" size={20} /><span>Shop</span></button><button className={activeView === "categories" ? "active" : ""} onClick={() => navigateTo("categories")} aria-current={activeView === "categories" ? "page" : undefined}><Icon name="shop" size={20} /><span>Categories</span></button><button className={activeView === "about" ? "active" : ""} onClick={() => navigateTo("about")} aria-current={activeView === "about" ? "page" : undefined}><Icon name="info" size={20} /><span>About</span></button><button className={activeView === "account" ? "active" : ""} onClick={() => navigateTo("account")} aria-current={activeView === "account" ? "page" : undefined}><Icon name="user" size={20} /><span>Account</span></button></nav>
    {activeView === "account" && customerAccount}
    {activeView === "wishlist" && <section className="account-page wishlist-page">
      <div className="account-section-heading wishlist-heading">
        <div><p className="eyebrow">Saved for later</p><h1>My Wishlist <span aria-hidden="true">♥</span></h1></div>
        <span>{wishlistProducts.length} {wishlistProducts.length === 1 ? "item" : "items"}</span>
      </div>
      {wishlistProducts.length ? <div className="wishlist-grid">
        {wishlistProducts.map((product) => <article className="wishlist-card" key={product.id}>
          <div className="wishlist-card-image" style={{ backgroundImage: `url(${product.image})` }} role="img" aria-label={product.name}>
            <button className="wishlist-remove" onClick={() => removeFromWishlist(product)} aria-label={`Remove ${product.name} from wishlist`}><Icon name="favorite" size={19} /></button>
            {product.badge && <span className="product-badge">{product.badge}</span>}
          </div>
          <div className="wishlist-card-info">
            <p className="eyebrow">{product.category}</p><h3>{product.name}</h3>
            <p className="wishlist-card-price">{money.format(product.price)}{product.originalPrice > product.price && <del>{money.format(product.originalPrice)}</del>}</p>
            <button className="add-to-cart-button" onClick={() => addToCart(product)}>Add to cart <Icon name="bag" size={16} /></button>
          </div>
        </article>)}
      </div> : <div className="wishlist-empty">
        <div className="wishlist-empty-icon"><Icon name="heart" size={25} /></div>
        <h3>Your wishlist is empty</h3><p>Save products you love and find them here later.</p>
        <button className="primary-button" onClick={() => navigateTo("shop")}>Continue Shopping <Icon name="arrow" size={17} /></button>
      </div>}
    </section>}
    <section className="hero" id="top" style={{ "--hero-background-image": `url("${permanentHomepageBackground}")` }}>
      <div className="hero-copy">
        <p className="hero-tag"></p>
        <h1>
          <span className="hero-heading-line">Discover</span><br />
          <span className="hero-heading-line">Style That</span><br />
          <span className="hero-heading-line">Defines You <span className="hero-brand-name"><span className="hero-brand-with">With</span> Virtuous Matess Ventures</span></span>
        </h1>
        <p className="hero-text"></p>
        <div className="hero-actions">
          <button onClick={() => navigateTo("shop")} className="primary-button">Shop Now </button>
          <button onClick={() => navigateTo("categories")} className="secondary-button"><span aria-hidden="true">▷</span> View Lookbook</button>
        </div>
        <div className="hero-benefits"><span></span></div>
      </div>
    </section>
    {activeView === "home" && <div
      className="home-background-continuation"
      aria-hidden="true"
      style={{ "--home-background-continuation-image": `url("${permanentHomepageBackgroundContinuation}")` }}
    />}
    {(activeView === "shop" || activeView === "categories" || activeView === "about") && <>
      <section className={`shop-section${activeView === "categories" ? " category-shop-section" : ""}`} id="shop">
        <header className="catalog-heading">
          {activeView === "categories" && <>
            <div><h1>Shop by category</h1></div>
            <p>Explore our collection by category to find the products that fit your routine.</p>
          </>}
        </header>
        {activeView === "categories" && <div className="catalog-controls has-category-tabs">
          <div className="category-tabs" role="group" aria-label="Filter products by category">
            {["All", ...availableCategories].map((category) => {
              return <button key={category} type="button" aria-pressed={activeCategory === category} className={activeCategory === category ? "active" : ""} onClick={() => setActiveCategory(category)}>
                {category}
              </button>;
            })}
          </div>
        </div>
        }
        <div className="product-results-summary" aria-live="polite">
          <span>{filteredProducts.length} {filteredProducts.length === 1 ? "product" : "products"}</span>
          {activeView === "categories" && activeCategory !== "All" && <span>in {activeCategory}</span>}
        </div>
        {filteredProducts.length ? <div className="product-grid">{filteredProducts.map((product) => <ProductCard key={product.id} product={product} onAdd={addToCart} onPreview={openProductDetail} isWishlisted={wishlist.includes(product.id)} onToggleWishlist={toggleWishlist} />)}</div> : <div className="empty-state"><p>No products found for that search.</p><button className="text-button" onClick={() => { setSearch(""); setActiveCategory("All"); }}>View all products <Icon name="arrow" size={16} /></button></div>}
      </section>
      {activeView !== "categories" && <section className="newsletter"><p className="eyebrow">A note from Virtuous Matess Ventures</p><h2>Good things, in your inbox.</h2><form onSubmit={(event) => { event.preventDefault(); setToast("Welcome to the Virtuous Matess Ventures list."); event.currentTarget.reset(); }}><input type="email" required placeholder="Your email address" aria-label="Your email address" /><button aria-label="Subscribe"><Icon name="arrow" /></button></form><small>By subscribing, you agree to receive marketing emails. Unsubscribe anytime.</small></section>}
      {activeView === "about" && <section className="about-page">
        <header className="about-hero">
          <div className="about-hero-copy">
            <p className="eyebrow">A little about us</p>
            <h1>Everyday style,<br /><em>thoughtfully found.</em></h1>
            <p>We bring together carefully selected fashion, home, and everyday essentials to make finding the things you love feel simple.</p>
            <button className="primary-button" onClick={() => navigateTo("shop")}>Explore the collection <Icon name="arrow" size={17} /></button>
            <div className="about-hero-signoff"><span>VMV</span><p>Thoughtful finds.<br />A more considered everyday.</p></div>
          </div>
        </header>
        <section className="about-story">
          <div className="about-story-label"><span>01</span><p className="eyebrow">Our approach</p></div>
          <div className="about-story-copy">
            <h2>A thoughtful edit for the way you live.</h2>
            <p>Virtuous Matess Ventures brings together fashion, home, and everyday essentials from trusted sellers. We believe great shopping should feel clear at every step—from discovering something new to getting help with an order.</p>
          </div>
        </section>
        <section className="about-benefits">
          <div className="about-section-heading">
            <div><p className="eyebrow">The experience</p><h2>Considered in every detail.</h2></div>
            <p>A simpler, more personal way to shop for the things you reach for every day.</p>
          </div>
          <div className="about-benefit-list">
            <article><span>01</span><div><h3>Thoughtful selection</h3><p>Fashion, home, and everyday essentials selected with care.</p></div></article>
            <article><span>02</span><div><h3>Shopping made simple</h3><p>A clear experience from browsing through checkout and delivery.</p></div></article>
            <article><span>03</span><div><h3>Here when you need us</h3><p>Our team is ready to help with products, orders, and next steps.</p></div></article>
          </div>
        </section>
        <section className="about-values">
          <div><p className="eyebrow">What matters to us</p><h2>Our values, simply.</h2></div>
          <ul><li>Quality</li><li>Trust</li><li>Customer care</li><li>Transparency</li></ul>
        </section>
        <section className="about-contact">
          <div className="about-contact-copy"><p className="eyebrow">A real person, ready to help</p><h2>We’re here for you.</h2><p className="about-contact-intro">Questions about a product or order? Get in touch with our team and we’ll help you find the right next step.</p>
            {whatsappHref && <a className="about-whatsapp-link" href={whatsappHref} target="_blank" rel="noreferrer"><WhatsAppIcon aria-hidden="true" /> Chat with us on WhatsApp <Icon name="arrow" size={16} /></a>}
          </div>
          <div className="about-contact-card"><span className="about-contact-mark"><Icon name="help" size={22} /></span><p>We’d love to hear from you.</p><span>Product questions · Order support · General enquiries</span></div>
        </section>
      </section>}
    </>}
    {activeView === "account" && customerSession && mobileAccountSectionOpen && <button className="account-mobile-back" onClick={() => setMobileAccountSectionOpen(false)}>← Back to account sections</button>}
    <footer className="landing-footer"><p>© 2026 Virtuous Matess Ventures</p><p>Made with intention</p></footer>
    {toast && <div className="toast"><span><Icon name="check" size={17} /></span>{toast}</div>}
    {isCartOpen && <><button className="modal-backdrop cart-modal-backdrop" onClick={() => setCartOpen(false)} aria-label="Close cart" /><aside className="cart-drawer" aria-modal="true" role="dialog" aria-label="Your shopping cart"><div className="drawer-header"><h2>Your cart <span>({cartCount})</span></h2><button className="icon-button" onClick={() => setCartOpen(false)} aria-label="Close cart"><Icon name="close" /></button></div>{cart.length ? <><div className="cart-items">{cart.map((item) => <div className="cart-item" key={cartLineKey(item)}><span className="cart-image" style={{ backgroundImage: `url(${item.image})` }} /><div><p className="eyebrow">{item.category}</p><h3>{item.name}</h3><p>{item.size} · {money.format(item.price)}</p><div className="quantity"><button onClick={() => updateQuantity(item.id, item.size, -1)} aria-label={`Decrease ${item.name} size ${item.size}`}><Icon name="minus" size={14} /></button><span>{item.quantity}</span><button onClick={() => updateQuantity(item.id, item.size, 1)} aria-label={`Increase ${item.name} size ${item.size}`} disabled={Number.isInteger(item.stockQuantity) && cart.filter((line) => line.id === item.id).reduce((total, line) => total + line.quantity, 0) >= item.stockQuantity}><Icon name="plus" size={14} /></button></div></div><button className="remove-button" onClick={() => updateQuantity(item.id, item.size, -item.quantity)}>Remove</button></div>)}</div><div className="cart-summary"><p><span>Subtotal</span><b>{money.format(subtotal)}</b></p><p className="total"><span>Total</span><b>{money.format(subtotal + shipping)}</b></p><button className="primary-button wide" onClick={openCheckout}>Secure checkout <Icon name="arrow" size={18} /></button><small><Icon name="shield" size={14} /> Delivery details first · sign in required before payment</small></div></> : <div className="cart-empty"><div className="empty-bag"><Icon name="bag" size={28} /></div><h3>Your cart is waiting.</h3><p>Add an essential to begin your ritual.</p><button className="primary-button" onClick={() => { setCartOpen(false); navigateTo("shop"); }}>Shop collection <Icon name="arrow" size={18} /></button></div>}</aside></>}
    {productDetail && <><button className="modal-backdrop" onClick={() => setProductDetail(null)} aria-label="Close product details" /><div className="product-modal" role="dialog" aria-modal="true" aria-label={productDetail.name}><button className="icon-button close-modal" onClick={() => setProductDetail(null)} aria-label="Close product details"><Icon name="close" /></button><div className="modal-product-image" style={{ backgroundImage: `url(${productDetail.image})` }} /><div className="modal-product-panel"><div className="modal-product-copy"><p className="eyebrow">{productDetail.category}</p><h2>{productDetail.name}</h2><label className="product-size-choice">Choose a size<select value={selectedProductSize} onChange={(event) => setSelectedProductSize(event.target.value)}>{getProductSizePrices(productDetail).map((option) => <option key={option.size} value={option.size}>{option.size} · {money.format(Number(option.price))}</option>)}</select></label><p className="modal-price">{money.format(getPriceForProductSize(productDetail, selectedProductSize) ?? productDetail.price)} <span>· {selectedProductSize}</span></p><button className="account-text-action product-modal-wishlist" onClick={() => toggleWishlist(productDetail)}><Icon name={wishlist.includes(productDetail.id) ? "favorite" : "heart"} size={17} /> {wishlist.includes(productDetail.id) ? "Saved to wishlist" : "Save to wishlist"}</button><section className="product-guide" aria-label="Product guide"><h3>Product Guide</h3><details open><summary>Product Description</summary><p>{productDetail.description || "Product information is not available yet."}</p></details></section></div><div className="modal-product-actions"><button className="primary-button wide" onClick={() => { addToCart(productDetail, selectedProductSize); setProductDetail(null); setCartOpen(true); }} disabled={Number.isInteger(productDetail.stockQuantity) && productDetail.stockQuantity <= 0}>{Number.isInteger(productDetail.stockQuantity) && productDetail.stockQuantity <= 0 ? "Out of stock" : <>Add to cart <Icon name="bag" size={18} /></>}</button><p className="detail-note"><Icon name="shield" size={17} /> Thoughtfully formulated. Always cruelty-free.</p></div></div></div></>}
    {showCheckout && (
      <>
        <button className="modal-backdrop checkout-modal-backdrop" onClick={() => setShowCheckout(false)} aria-label="Close checkout" />
        <section className={`checkout-modal checkout-dialog${placedOrderId ? " checkout-confirmation-dialog" : ""}`} role="dialog" aria-modal="true" aria-labelledby={placedOrderId ? undefined : "checkout-title"} aria-label={placedOrderId ? "Order confirmation" : undefined}>
          <button className="icon-button close-modal" onClick={() => setShowCheckout(false)} aria-label={placedOrderId ? "Close order confirmation" : "Close checkout"}><Icon name="close" /></button>
          {!placedOrderId && <header className="checkout-heading">
            <p className="eyebrow">Virtuous Matess Ventures</p>
            <h2 id="checkout-title">Checkout</h2>
          </header>}
          {placedOrderId ? (
            <div className="checkout-success">
              <header className="checkout-success-header">
                <p className="checkout-order-reference"><span>Order</span><strong>#{placedOrderId.slice(0, 8).toUpperCase()}</strong></p>
                <h3>Complete your payment</h3>
                <p>Use Mobile Money to continue your order.</p>
              </header>
              <section className="checkout-payment-form" aria-labelledby="checkout-payment-heading">
                <div className="checkout-payment-form-heading">
                  <span aria-hidden="true">01</span>
                  <div>
                    <h4 id="checkout-payment-heading">Mobile Money payment</h4>
                    <p>Send your payment to this number.</p>
                  </div>
                </div>
                <div className="checkout-payment-number-section">
                  <p className="checkout-payment-label">Mobile Money number</p>
                  <div className="checkout-payment-number-wrap">
                    <button
                      type="button"
                      className="checkout-payment-number"
                      aria-label={`Copy Mobile Money number ${momoPaymentNumber}`}
                      title="Click to copy"
                      onClick={copyMomoPaymentNumber}
                    >
                      <span className="checkout-payment-number-value">{momoPaymentNumber}</span>
                      <span className="checkout-payment-number-hint">Tap number to copy</span>
                    </button>
                  </div>
                  {momoNumberCopied && <p className="checkout-copy-status" role="status" aria-live="polite">Mobile Money number copied.</p>}
                </div>
                {checkoutError && <p className="form-error" role="alert">{checkoutError}</p>}
                <a className="primary-button wide checkout-call-link" href={`tel:${momoPaymentNumber}`}>
                  Pay with momo <Icon name="arrow" size={18} />
                </a>
              </section>
              <p className="checkout-payment-note">We’ll confirm your payment before processing the order.</p>
              <button className="account-text-action checkout-done-button" type="button" onClick={() => setShowCheckout(false)}>Continue shopping</button>
            </div>
          ) : (
            <div className="checkout-layout">
              <form className="checkout-form" onSubmit={completeCheckout}>
                <div className="checkout-section-heading">
                  <h3>Delivery details</h3>
                  <p>Where should we bring your finds?</p>
                </div>
                <label htmlFor="checkout-name">Full name<input id="checkout-name" required autoComplete="name" maxLength={120} value={checkoutDetails.customerName ?? customerSession?.user?.user_metadata?.full_name ?? ""} onChange={(event) => setCheckoutDetails({ ...checkoutDetails, customerName: event.target.value })} placeholder="Your full name" /></label>
                <label htmlFor="checkout-email">Email address<input id="checkout-email" required autoComplete="email" type="email" maxLength={254} value={checkoutDetails.customerEmail || customerSession?.user?.email || ""} onChange={(event) => setCheckoutDetails({ ...checkoutDetails, customerEmail: event.target.value })} placeholder="you@example.com" /></label>
                <label htmlFor="checkout-phone">Phone number<input id="checkout-phone" required autoComplete="tel" type="tel" minLength={7} maxLength={30} value={checkoutDetails.phone} onChange={(event) => setCheckoutDetails({ ...checkoutDetails, phone: event.target.value })} placeholder="e.g. 024 000 0000" /></label>
                <label htmlFor="checkout-address">Delivery address<textarea id="checkout-address" required autoComplete="street-address" minLength={8} value={checkoutDetails.shippingAddress} onChange={(event) => setCheckoutDetails({ ...checkoutDetails, shippingAddress: event.target.value })} onBlur={() => saveDeliveryDetails(checkoutDetails.shippingAddress, checkoutDetails.city)} placeholder="House number, street, landmark" /></label>
                <label htmlFor="checkout-city">City / town<input id="checkout-city" required autoComplete="address-level2" minLength={2} maxLength={120} value={checkoutDetails.city} onChange={(event) => setCheckoutDetails({ ...checkoutDetails, city: event.target.value })} onBlur={() => saveDeliveryDetails(checkoutDetails.shippingAddress, checkoutDetails.city)} placeholder="e.g. Accra" /></label>
                {checkoutError && <p className="form-error" role="alert">{checkoutError}</p>}
                <button className="primary-button wide" type="submit" disabled={orderSubmitting}>
                  {orderSubmitting ? "Placing order…" : "Place order"} <Icon name="arrow" size={18} />
                </button>
                <small><Icon name="shield" size={14} /> Your order will be sent to our sales team. Pay by Mobile Money after placing it.</small>
              </form>
              <aside className="checkout-summary">
                <div className="checkout-summary-heading"><h3>Order summary</h3><span>{cartCount} {cartCount === 1 ? "item" : "items"}</span></div>
                <div className="checkout-summary-items">{cart.map((item) => (
                  <article className="checkout-summary-item" key={item.id}>
                    <span className="checkout-summary-image" style={{ backgroundImage: `url(${item.image})` }} role="img" aria-label={item.name} />
                    <div><h4>{item.name}</h4><p>Qty {item.quantity}</p></div>
                    <strong>{money.format(item.price * item.quantity)}</strong>
                  </article>
                ))}</div>
                <div className="checkout-summary-totals">
                  <p><span>Subtotal</span><b>{money.format(subtotal)}</b></p>
                  <p className="checkout-summary-total"><span>Total</span><b>{money.format(subtotal + shipping)}</b></p>
                </div>
              </aside>
            </div>
          )}
        </section>
      </>
    )}
  </main>;
}
