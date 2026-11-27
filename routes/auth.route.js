const express = require('express');
const router = express.Router();
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const auth = require('../middleware/auth');
const User = require('../models/User');
const sendEmail = require("../utils/sendEmail");
const Product = require('../models/Product');
const crypto = require("crypto");

/* ===============================
   GET CURRENT USER
================================ */
router.get('/', auth, async (req, res) => {
  const user = await User.findById(req.user.id).select('-password');
  res.json(user);
});

/* ===============================
   REGISTER WITH OTP
================================ */
const generateOTP = () =>
  Math.floor(100000 + Math.random() * 900000).toString();

router.post("/register", async (req, res) => {
  const { name, email, password } = req.body;

  let user = await User.findOne({ email });
  const otp = generateOTP();
  const hashedPassword = await bcrypt.hash(password, 10);

  if (!user) {
    user = new User({
      name,
      email,
      password: hashedPassword,
    });
  }

  user.otp = otp;
  user.otpExpires = Date.now() + 10 * 60 * 1000;
  user.isVerified = false;

  await user.save();

  await sendEmail({
    to: email,
    subject: "Verify Email",
    html: `<h2>Your OTP: ${otp}</h2>`
  });

  res.json({ message: "OTP sent", email });
});

/* ===============================
   VERIFY OTP
================================ */
router.post("/verify-otp", async (req, res) => {
  const { email, otp } = req.body;

  const user = await User.findOne({ email });

  if (!user || user.otp !== otp)
    return res.status(400).json({ message: "Invalid OTP" });

  if (user.otpExpires < Date.now())
    return res.status(400).json({ message: "OTP expired" });

  user.isVerified = true;
  user.otp = undefined;
  user.otpExpires = undefined;

  await user.save();

  const token = jwt.sign(
    { id: user._id, role: user.role },
    process.env.JWT_SECRET,
    { expiresIn: "7d" }
  );

  res.json({ token, user });
});

/* ===============================
   LOGIN
================================ */
router.post("/login", async (req, res) => {
  try {
    console.log("👉 LOGIN BODY:", req.body);

    const { email, password } = req.body;

    if (!email || !password) {
      console.log("❌ Missing email or password");
      return res.status(400).json({ message: "Email & password required" });
    }

    const user = await User.findOne({ email });
    console.log("👉 USER FOUND:", user);

    if (!user) {
      console.log("❌ User not found");
      return res.status(400).json({ message: "Invalid credentials" });
    }

    if (!user.isVerified) {
      console.log("❌ User not verified");
      return res.status(403).json({ message: "Verify email first" });
    }

    const isMatch = await bcrypt.compare(password, user.password);
    console.log("👉 PASSWORD MATCH:", isMatch);

    if (!isMatch) {
      console.log("❌ Wrong password");
      return res.status(400).json({ message: "Invalid credentials" });
    }

    const token = jwt.sign(
      { id: user._id, role: user.role },
      process.env.JWT_SECRET,
      { expiresIn: "4h" }
    );

    console.log("✅ LOGIN SUCCESS");

    res.json({
      token,
      user: {
        _id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        addresses: user.addresses || [],
      },
    });

  } catch (err) {
    console.error("🔥 LOGIN ERROR:", err);
    res.status(500).json({ message: "Server error" });
  }
});
/* ===============================
   ADDRESS APIs
================================ */
router.post("/address", auth, async (req, res) => {
  const user = await User.findById(req.user.id);
  const { _id, ...data } = req.body;

  user.addresses.push(data);
  await user.save();

  res.json(user.addresses);
});
router.get("/profile", auth, async (req, res) => {
  try {
    console.log("👉 PROFILE API HIT");

    const user = await User.findById(req.user.id).select("-password");

    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    res.json(user);
  } catch (err) {
    console.error("PROFILE ERROR:", err);
    res.status(500).json({ message: "Server error" });
  }
});

router.get("/address", auth, async (req, res) => {
  const user = await User.findById(req.user.id);
  res.json(user.addresses);
});

router.delete("/address/:id", auth, async (req, res) => {
  const user = await User.findById(req.user.id);

  user.addresses = user.addresses.filter(
    a => a._id.toString() !== req.params.id
  );

  await user.save();
  res.json(user.addresses);
});
router.post("/admin-login", async (req, res) => {
     try {
   console.log("[ADMIN LOGIN] body:", req.body);
  const { email, password } = req.body;

  const user = await User.findOne({ email });
  if (!user) {
    return res.status(400).json({ message: "Invalid credentials" });
  }

  if (user.role !== "admin") {
    return res.status(403).json({ message: "Not an admin" });
  }

  const isMatch = await bcrypt.compare(password, user.password);
  if (!isMatch) {
    return res.status(400).json({ message: "Invalid credentials" });
  }

  const token = jwt.sign(
    { user: { id: user._id, role: user.role } },
    process.env.JWT_SECRET,
    { expiresIn: "4h" }
  );

  res.json({ token, user });
  } catch (err) {
    console.error("[ADMIN LOGIN ERROR]", err);
    res.status(500).json({ message: "Server error" });
  }
});

/* ===============================
   WISHLIST APIs
================================ */

// GET USER WISHLIST
router.get('/wishlist', auth, async (req, res) => {
  try {
    const user = await User.findById(req.user.id)
      .populate('wishlist')
      .select('wishlist');

    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found',
      });
    }

    res.json({
      success: true,
      wishlist: user.wishlist || [],
    });
  } catch (error) {
    console.error('GET WISHLIST ERROR:', error);
    res.status(500).json({
      success: false,
      message: 'Unable to fetch wishlist',
    });
  }
});

// ADD PRODUCT TO WISHLIST
router.post('/wishlist/:productId', auth, async (req, res) => {
  try {
    const { productId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(productId)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid product ID',
      });
    }

    const product = await Product.findById(productId);

    if (!product) {
      return res.status(404).json({
        success: false,
        message: 'Product not found',
      });
    }

    const user = await User.findByIdAndUpdate(
      req.user.id,
      {
        $addToSet: { wishlist: product._id },
      },
      { new: true }
    ).populate('wishlist');

    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found',
      });
    }

    res.json({
      success: true,
      message: 'Added to favorites',
      wishlist: user.wishlist,
    });
  } catch (error) {
    console.error('ADD WISHLIST ERROR:', error);
    res.status(500).json({
      success: false,
      message: 'Unable to add favorite',
    });
  }
});

// REMOVE PRODUCT FROM WISHLIST
router.delete('/wishlist/:productId', auth, async (req, res) => {
  try {
    const { productId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(productId)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid product ID',
      });
    }

    const user = await User.findByIdAndUpdate(
      req.user.id,
      {
        $pull: { wishlist: productId },
      },
      { new: true }
    ).populate('wishlist');

    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found',
      });
    }

    res.json({
      success: true,
      message: 'Removed from favorites',
      wishlist: user.wishlist,
    });
  } catch (error) {
    console.error('REMOVE WISHLIST ERROR:', error);
    res.status(500).json({
      success: false,
      message: 'Unable to remove favorite',
    });
  }
});


/* ===============================
   FORGOT PASSWORD
================================ */

router.post("/forgot-password", async (req, res) => {
  try {
    const { email } = req.body;

    if (!email) {
      return res.status(400).json({
        message: "Email is required",
      });
    }

    const user = await User.findOne({
      email: email.trim().toLowerCase(),
      isVerified: true,
    });

    // Always return the same response to avoid revealing
    // whether an email address has an account.
    const successMessage =
      "If an account exists with this email, a password reset link has been sent.";

    if (!user) {
      return res.json({ message: successMessage });
    }

    // Generate a secure random token
    const resetToken = crypto.randomBytes(32).toString("hex");

    // Store only the hashed token in MongoDB
    user.resetPasswordToken = crypto
      .createHash("sha256")
      .update(resetToken)
      .digest("hex");

    // Token expires after 15 minutes
    user.resetPasswordExpires = Date.now() + 15 * 60 * 1000;

    await user.save();

    // Frontend reset password URL
    const resetUrl =
      `${process.env.FRONTEND_URL}/reset-password?token=${resetToken}`;

    try {
      await sendEmail({
        to: user.email,
        subject: "Reset Your Trendverse Password",
        html: `
          <div style="font-family: Arial, sans-serif; max-width: 550px; margin: auto; padding: 25px;">
            <h2 style="color: #FF3F6C;">Trendverse Password Reset</h2>

            <p>Hello ${user.name},</p>

            <p>We received a request to reset your password.</p>

            <p>Click the button below to create a new password:</p>

            <a
              href="${resetUrl}"
              style="
                display: inline-block;
                background: #FF3F6C;
                color: white;
                padding: 12px 25px;
                text-decoration: none;
                border-radius: 6px;
                font-weight: bold;
              "
            >
              Reset Password
            </a>

            <p style="margin-top: 25px;">
              This link expires in 15 minutes.
            </p>

            <p>If you did not request this, you can ignore this email.</p>

            <p>Regards,<br/>Trendverse Team</p>
          </div>
        `,
      });
    } catch (emailError) {
      // Invalidate the token if the email could not be sent
      user.resetPasswordToken = undefined;
      user.resetPasswordExpires = undefined;
      await user.save();

      throw emailError;
    }

    res.json({ message: successMessage });

  } catch (error) {
    console.error("FORGOT PASSWORD ERROR:", error);

    res.status(500).json({
      message: "Unable to process your request. Please try again later.",
    });
  }
});


/* ===============================
   RESET PASSWORD
================================ */

router.post("/reset-password", async (req, res) => {
  try {
    const { token, password } = req.body;

    if (!token || !password) {
      return res.status(400).json({
        message: "Token and new password are required",
      });
    }

    if (password.length < 8) {
      return res.status(400).json({
        message: "Password must be at least 8 characters long",
      });
    }

    // Hash the token received from frontend
    const hashedToken = crypto
      .createHash("sha256")
      .update(token)
      .digest("hex");

    // Find user with a valid, unexpired reset token
    const user = await User.findOne({
      resetPasswordToken: hashedToken,
      resetPasswordExpires: { $gt: Date.now() },
    });

    if (!user) {
      return res.status(400).json({
        message: "Password reset link is invalid or expired",
      });
    }

    // Hash the new password
    user.password = await bcrypt.hash(password, 10);

    // Remove token so it cannot be reused
    user.resetPasswordToken = undefined;
    user.resetPasswordExpires = undefined;

    await user.save();

    res.json({
      success: true,
      message: "Password reset successfully. Please login with your new password.",
    });

  } catch (error) {
    console.error("RESET PASSWORD ERROR:", error);

    res.status(500).json({
      message: "Unable to reset password. Please try again.",
    });
  }
});

module.exports = router;