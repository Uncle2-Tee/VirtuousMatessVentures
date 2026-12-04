const whatsappNumber = (process.env.NEXT_PUBLIC_WHATSAPP_NUMBER || "233277162925").replace(/\D/g, "");

export const whatsappHref = whatsappNumber ? `https://wa.me/${whatsappNumber}` : "";
