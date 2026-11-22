
const express = require("express");
const router = express.Router();

const auth = require("../middleware/auth");
const adminAuth = require("../middleware/adminAuth");
const Order = require("../models/Order");

// ========================================
// GET ALL ORDERS (ADMIN)
// GET /admin/orders
// ========================================

router.get("/", auth, adminAuth, async (req, res) => {
  try {
    const orders = await Order.find()
      .populate("user", "name email")
      .populate("orderItems.product")
      .sort({ createdAt: -1 });

    res.json(orders);
  } catch (error) {
    console.error("FETCH ALL ORDERS ERROR:", error);

    res.status(500).json({
      message: "Could not fetch orders",
    });
  }
});

// ========================================
// GET SINGLE ORDER DETAILS (ADMIN)
// GET /admin/orders/:id
// ========================================

router.get("/:id", auth, adminAuth, async (req, res) => {
  try {
    const { id } = req.params;

    // Validate MongoDB ObjectId
    if (!/^[0-9a-fA-F]{24}$/.test(id)) {
      return res.status(400).json({
        message: "Invalid order ID",
      });
    }

    const order = await Order.findById(id)
      .populate("user", "name email")
      .populate("orderItems.product");

    if (!order) {
      return res.status(404).json({
        message: "Order not found",
      });
    }

    res.json({
      success: true,
      order,
    });
  } catch (error) {
    console.error("FETCH ORDER DETAILS ERROR:", error);

    res.status(500).json({
      message: "Could not fetch order details",
    });
  }
});

// ========================================
// UPDATE ORDER STATUS (ADMIN)
// PUT /admin/orders/:id/status
// ========================================

router.put("/:id/status", auth, adminAuth, async (req, res) => {
  try {
    const { status } = req.body;

    const allowedStatuses = [
      "Pending",
      "Confirmed",
      "Shipped",
      "Out for Delivery",
      "Delivered",
      "Cancelled",
    ];

    if (!allowedStatuses.includes(status)) {
      return res.status(400).json({
        message: "Invalid order status",
      });
    }

    const order = await Order.findById(req.params.id);

    if (!order) {
      return res.status(404).json({
        message: "Order not found",
      });
    }

    order.status = status;

    if (status === "Delivered") {
      order.deliveredAt = new Date();
    } else {
      order.deliveredAt = undefined;
    }

    await order.save();

    res.json({
      success: true,
      message: "Order status updated",
      order,
    });
  } catch (error) {
    console.error("UPDATE ORDER STATUS ERROR:", error);

    res.status(500).json({
      message: "Status update failed",
    });
  }
});

// ========================================
// DELETE ORDER (ADMIN)
// DELETE /admin/orders/:id
// ========================================

router.delete("/:id", auth, adminAuth, async (req, res) => {
  try {
    const order = await Order.findByIdAndDelete(req.params.id);

    if (!order) {
      return res.status(404).json({
        message: "Order not found",
      });
    }

    res.json({
      success: true,
      message: "Order deleted successfully",
    });
  } catch (error) {
    console.error("DELETE ORDER ERROR:", error);

    res.status(500).json({
      message: "Order deletion failed",
    });
  }
});

module.exports = router;
