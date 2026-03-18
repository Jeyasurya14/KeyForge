import { env } from "@keyforge/env/server";
import Razorpay from "razorpay";

export const razorpay = new Razorpay({
  key_id: env.RAZORPAY_KEY_ID,
  key_secret: env.RAZORPAY_KEY_SECRET,
});
