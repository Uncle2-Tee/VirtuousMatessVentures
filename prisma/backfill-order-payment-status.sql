UPDATE public.orders
SET payment_status = 'paid'
WHERE payment_status = 'pending'
  AND status IN ('payment_review', 'processing', 'shipped', 'delivered');
