const dns = require("dns");
dns.setServers(["8.8.8.8", "1.1.1.1"]);

const express = require("express");
const mongoose = require("mongoose");
const cors = require("cors");
const dotenv = require("dotenv");
const path = require("path");
const { OAuth2Client } = require("google-auth-library");

dotenv.config({ path: path.join(__dirname, ".env") });

const app = express();
const PORT = Number(process.env.PORT || 5000);

app.use(
  cors({
    origin: "http://localhost:5173",
    credentials: true,
  })
);
app.use(express.json());

const googleClient = new OAuth2Client(process.env.GOOGLE_CLIENT_ID || "");

const userSchema = new mongoose.Schema(
  {
    name: { type: String, default: "" },
    email: { type: String, required: true, unique: true, trim: true },
    googleId: { type: String, default: "", sparse: true, unique: true },
    picture: { type: String, default: "" },
    loginMethod: { type: String, default: "email" },
    createdAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

const parkingLocationSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    address: { type: String, required: true },
    city: { type: String, required: true },
    district: { type: String, default: "" },
    state: { type: String, default: "" },
    latitude: { type: Number, required: true },
    longitude: { type: Number, required: true },
    totalSlots: { type: Number, default: 0 },
    availableSlots: { type: Number, default: 0 },
    status: {
      type: String,
      enum: ["Live", "Busy", "Full"],
      default: "Live",
    },
  },
  { timestamps: true }
);

const parkingSlotSchema = new mongoose.Schema(
  {
    locationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "ParkingLocation",
      required: true,
    },
    slotNumber: { type: String, required: true },
    zone: { type: String, default: "A" },
    status: {
      type: String,
      enum: ["available", "occupied", "waiting", "reserved"],
      default: "available",
    },
    vehicleType: { type: String, default: "standard" },
    reservedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    reservedAt: { type: Date, default: null },
    occupiedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    occupiedAt: { type: Date, default: null },
    estimatedFreeAt: { type: Date, default: null },
    waitingRequestedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    vehicleNumber: { type: String, default: "" },
    walkDistance: { type: Number, default: 0 },
    estimatedTimeMinutes: { type: Number, default: 0 },
    priority: { type: Number, default: 0 },
  },
  { timestamps: true }
);

const reservationSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    userEmail: { type: String, default: "" },
    userName: { type: String, default: "" },
    locationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "ParkingLocation",
      required: true,
    },
    slotId: { type: mongoose.Schema.Types.ObjectId, ref: "ParkingSlot", required: true },
    status: {
      type: String,
      enum: ["active", "completed", "cancelled", "expired"],
      default: "active",
    },
    reservedAt: { type: Date, required: true },
    expiresAt: { type: Date, default: null },
  },
  { timestamps: true }
);

const parkingSessionSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    locationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "ParkingLocation",
      required: true,
    },
    slotId: { type: mongoose.Schema.Types.ObjectId, ref: "ParkingSlot", required: true },
    entryTime: { type: Date, required: true },
    exitTime: { type: Date, default: null },
    duration: { type: Number, default: 0 },
    amount: { type: Number, default: 0 },
    status: {
      type: String,
      enum: ["active", "completed"],
      default: "active",
    },
  },
  { timestamps: true }
);

const paymentSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    reservationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Reservation",
      default: null,
    },
    amount: { type: Number, required: true },
    paymentStatus: {
      type: String,
      enum: ["pending", "successful", "failed"],
      default: "pending",
    },
    paymentMethod: { type: String, default: "demo" },
    transactionId: { type: String, default: "" },
    createdAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

const User = mongoose.model("User", userSchema);
const ParkingLocation = mongoose.model("ParkingLocation", parkingLocationSchema);
const ParkingSlot = mongoose.model("ParkingSlot", parkingSlotSchema);
const Reservation = mongoose.model("Reservation", reservationSchema);
const ParkingSession = mongoose.model("ParkingSession", parkingSessionSchema);
const Payment = mongoose.model("Payment", paymentSchema);

const isMongoReady = () => mongoose.connection.readyState === 1;

const locationStatusFromAvailability = (available, total) => {
  if (!total || available <= 0) return "Full";
  if (available / total < 0.35) return "Busy";
  return "Live";
};

const calculateSlotStatistics = (slots = []) => {
  const result = {
    total: slots.length,
    available: 0,
    occupied: 0,
    waiting: 0,
    reserved: 0,
  };

  slots.forEach((slot) => {
    if (!slot || !slot.status) return;
    if (slot.status === "available") result.available += 1;
    if (slot.status === "occupied") result.occupied += 1;
    if (slot.status === "waiting") result.waiting += 1;
    if (slot.status === "reserved") result.reserved += 1;
  });

  return result;
};

async function syncLocationAvailability(locationId) {
  if (!locationId) return null;

  const location = await ParkingLocation.findById(locationId);
  if (!location) return null;

  const totalSlots = await ParkingSlot.countDocuments({ locationId });
  const availableSlots = await ParkingSlot.countDocuments({
    locationId,
    status: "available",
  });

  location.totalSlots = totalSlots || location.totalSlots || 0;
  location.availableSlots = availableSlots;
  location.status = locationStatusFromAvailability(availableSlots, location.totalSlots);

  await location.save();
  return location;
}

async function findBestAvailableSlot(locationId) {
  const slots = await ParkingSlot.find({ locationId, status: "available" }).sort({ walkDistance: 1, estimatedTimeMinutes: 1, priority: 1, slotNumber: 1 });

  if (!slots.length) {
    return null;
  }

  return slots[0];
}

async function seedParkingData() {
  if (!isMongoReady()) return;

  const count = await ParkingLocation.countDocuments();
  if (count > 0) return;

  const sampleLocations = [
    {
      name: "Central Park Garage",
      address: "32 Anna Salai",
      city: "Chennai",
      district: "Chennai",
      state: "Tamil Nadu",
      latitude: 13.0827,
      longitude: 80.2707,
      totalSlots: 12,
      status: "Live",
    },
    {
      name: "Tech Square Parking",
      address: "T Nagar",
      city: "Chennai",
      district: "Chennai",
      state: "Tamil Nadu",
      latitude: 13.0618,
      longitude: 80.2337,
      totalSlots: 10,
      status: "Busy",
    },
    {
      name: "Station Plaza Parking",
      address: "Chennai Central",
      city: "Chennai",
      district: "Chennai",
      state: "Tamil Nadu",
      latitude: 13.0828,
      longitude: 80.2705,
      totalSlots: 14,
      status: "Live",
    },
    {
      name: "Green Valley Mall",
      address: "Coimbatore Road",
      city: "Madurai",
      district: "Madurai",
      state: "Tamil Nadu",
      latitude: 9.9252,
      longitude: 78.1198,
      totalSlots: 9,
      status: "Busy",
    },
    {
      name: "Lakeview Parking",
      address: "Riverfront Avenue",
      city: "Coimbatore",
      district: "Coimbatore",
      state: "Tamil Nadu",
      latitude: 11.0168,
      longitude: 76.9558,
      totalSlots: 11,
      status: "Live",
    },
  ];

  for (const locationData of sampleLocations) {
    const location = await ParkingLocation.create({
      name: locationData.name,
      address: locationData.address,
      city: locationData.city,
      district: locationData.district,
      state: locationData.state,
      latitude: locationData.latitude,
      longitude: locationData.longitude,
      totalSlots: locationData.totalSlots,
      availableSlots: 0,
      status: locationData.status,
    });

    const slotNames = ["A1", "A2", "A3", "A4", "A5", "B1", "B2", "B3", "B4", "B5", "C1", "C2"];
    const slotStatuses = ["occupied", "available", "waiting", "waiting", "available", "occupied", "available", "waiting", "occupied", "available", "occupied", "available"];
    const slotDocs = slotNames.map((slotNumber, index) => {
      const status = slotStatuses[index] || "available";
      const zone = slotNumber.charAt(0) || "A";
      const priority = zone === "A" ? 1 : zone === "B" ? 2 : 3;
      return {
        locationId: location._id,
        slotNumber,
        zone,
        status,
        vehicleType: index % 2 === 0 ? "compact" : "standard",
        estimatedFreeAt: status === "waiting" ? new Date(Date.now() + (index + 2) * 600000) : null,
        walkDistance: 2 + index % 5,
        estimatedTimeMinutes: 2 + index % 7,
        priority,
        vehicleNumber: status === "occupied" ? `TN${Math.floor(Math.random() * 9000 + 1000)}` : "",
      };
    });

    await ParkingSlot.insertMany(slotDocs);
    const availableSlots = slotDocs.filter((slot) => slot.status === "available").length;
    location.availableSlots = availableSlots;
    location.status = locationStatusFromAvailability(availableSlots, location.totalSlots);
    await location.save();
  }
}

const buildUserResponse = (user) => ({
  id: user._id.toString(),
  googleId: user.googleId || "",
  name: user.name || "User",
  email: user.email,
  picture: user.picture || "",
});

const sendDatabaseError = (res) => {
  return res.status(503).json({
    success: false,
    message: "Database is unavailable. Please check MongoDB configuration.",
  });
};

app.get("/", (req, res) => {
  res.send("ParkGuardian Backend is running");
});

app.get("/api/health", (req, res) => {
  res.json({
    success: true,
    message: "Backend healthy",
    database: isMongoReady() ? "connected" : "disconnected",
  });
});

app.post("/api/login/email", async (req, res) => {
  try {
    if (!isMongoReady()) {
      return sendDatabaseError(res);
    }

    const { email } = req.body;
    if (!email || !String(email).trim()) {
      return res.status(400).json({
        success: false,
        message: "Email is required",
      });
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    let user = await User.findOne({ email: normalizedEmail });

    if (!user) {
      user = await User.create({
        name: normalizedEmail.split("@")[0],
        email: normalizedEmail,
        loginMethod: "email",
      });
    }

    return res.json({
      success: true,
      message: "Email login successful",
      user: buildUserResponse(user),
    });
  } catch (error) {
    console.error("Email login error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to complete email login",
    });
  }
});

async function handleGoogleAuthRequest(req, res) {
  try {
    if (!isMongoReady()) {
      return sendDatabaseError(res);
    }

    const { credential } = req.body;
    if (!credential) {
      return res.status(400).json({
        success: false,
        message: "Google credential missing",
      });
    }

    if (!process.env.GOOGLE_CLIENT_ID) {
      return res.status(400).json({
        success: false,
        message: "Google client ID is not configured",
      });
    }

    const ticket = await googleClient.verifyIdToken({
      idToken: credential,
      audience: process.env.GOOGLE_CLIENT_ID,
    });

    const payload = ticket.getPayload();
    if (!payload || !payload.email) {
      return res.status(401).json({
        success: false,
        message: "Invalid Google credential",
      });
    }

    const googleId = payload.sub;
    const email = payload.email.toLowerCase();
    const name = payload.name || "Google User";
    const picture = payload.picture || "";

    let user = await User.findOne({ $or: [{ googleId }, { email }] });

    if (!user) {
      user = await User.create({
        name,
        email,
        googleId,
        picture,
        loginMethod: "google",
      });
    } else {
      user.googleId = googleId;
      user.name = name;
      user.email = email;
      user.picture = picture || user.picture || "";
      user.loginMethod = "google";
      await user.save();
    }

    return res.json({
      success: true,
      message: "Google login successful",
      user: buildUserResponse(user),
    });
  } catch (error) {
    console.error("Google authentication error:", error);
    return res.status(401).json({
      success: false,
      message: "Google authentication failed",
    });
  }
}

app.post("/api/auth/google", handleGoogleAuthRequest);
app.post("/api/login/google", handleGoogleAuthRequest);

app.get("/api/parking", async (req, res) => {
  try {
    if (!isMongoReady()) {
      return sendDatabaseError(res);
    }

    const locations = await ParkingLocation.find({}).sort({ createdAt: 1 });
    return res.json({ success: true, locations });
  } catch (error) {
    console.error("List parking error:", error);
    return res.status(500).json({ success: false, message: "Unable to fetch parking locations" });
  }
});

app.get("/api/parking/search", async (req, res) => {
  try {
    if (!isMongoReady()) {
      return sendDatabaseError(res);
    }

    const query = String(req.query.query || "").trim();
    if (!query) {
      const locations = await ParkingLocation.find({}).sort({ createdAt: 1 });
      return res.json({ success: true, locations });
    }

    const regex = new RegExp(query, "i");
    const locations = await ParkingLocation.find({
      $or: [{ name: regex }, { address: regex }, { city: regex }],
    }).sort({ name: 1 });

    return res.json({ success: true, locations });
  } catch (error) {
    console.error("Search parking error:", error);
    return res.status(500).json({ success: false, message: "Unable to search parking locations" });
  }
});

app.get("/api/parking/nearby", async (req, res) => {
  try {
    if (!isMongoReady()) {
      return sendDatabaseError(res);
    }

    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);

    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      return res.status(400).json({
        success: false,
        message: "Latitude and longitude are required",
      });
    }

    const locations = await ParkingLocation.find({});
    const nearbyLocations = locations
      .map((location) => {
        const distance = Math.sqrt(
          (location.latitude - lat) ** 2 + (location.longitude - lng) ** 2
        );
        return { ...location.toObject(), distanceKm: Number(distance * 111.32).toFixed(2) };
      })
      .filter((item) => Number(item.distanceKm) <= 15)
      .sort((a, b) => Number(a.distanceKm) - Number(b.distanceKm));

    return res.json({ success: true, locations: nearbyLocations });
  } catch (error) {
    console.error("Nearby parking error:", error);
    return res.status(500).json({ success: false, message: "Unable to fetch nearby parking" });
  }
});

app.get("/api/parking/live", async (req, res) => {
  try {
    if (!isMongoReady()) {
      return sendDatabaseError(res);
    }

    const locations = await ParkingLocation.find({}).sort({ name: 1 });
    const liveLocations = locations.map((location) => ({
      name: location.name,
      availableSlots: location.availableSlots,
      totalSlots: location.totalSlots,
      status: location.status,
    }));

    return res.json({ success: true, locations: liveLocations });
  } catch (error) {
    console.error("Live parking error:", error);
    return res.status(500).json({ success: false, message: "Unable to fetch live parking status" });
  }
});

app.get("/api/parking/:locationId", async (req, res) => {
  try {
    if (!isMongoReady()) {
      return sendDatabaseError(res);
    }

    const location = await ParkingLocation.findById(req.params.locationId);
    if (!location) {
      return res.status(404).json({ success: false, message: "Parking location not found" });
    }

    const slots = await ParkingSlot.find({ locationId: location._id }).sort({ slotNumber: 1 });
    const statistics = calculateSlotStatistics(slots);

    return res.json({
      success: true,
      location: {
        ...location.toObject(),
        district: location.district || location.city,
        state: location.state || "Tamil Nadu",
      },
      slots,
      statistics,
    });
  } catch (error) {
    console.error("Get parking location error:", error);
    return res.status(500).json({ success: false, message: "Unable to fetch parking location" });
  }
});

app.get("/api/parking/:locationId/slots", async (req, res) => {
  try {
    if (!isMongoReady()) {
      return sendDatabaseError(res);
    }

    const location = await ParkingLocation.findById(req.params.locationId);
    if (!location) {
      return res.status(404).json({ success: false, message: "Parking location not found" });
    }

    const slots = await ParkingSlot.find({ locationId: location._id }).sort({ slotNumber: 1 });
    return res.json({ success: true, slots });
  } catch (error) {
    console.error("Get slots error:", error);
    return res.status(500).json({ success: false, message: "Unable to fetch parking slots" });
  }
});

app.get("/api/parking/slot/:slotId", async (req, res) => {
  try {
    if (!isMongoReady()) {
      return sendDatabaseError(res);
    }

    const slot = await ParkingSlot.findById(req.params.slotId);
    if (!slot) {
      return res.status(404).json({ success: false, message: "Slot not found" });
    }

    return res.json({ success: true, slot });
  } catch (error) {
    console.error("Get slot error:", error);
    return res.status(500).json({ success: false, message: "Unable to fetch slot" });
  }
});

app.get("/api/parking/:locationId/best-match", async (req, res) => {
  try {
    if (!isMongoReady()) {
      return sendDatabaseError(res);
    }

    const location = await ParkingLocation.findById(req.params.locationId);
    if (!location) {
      return res.status(404).json({ success: false, message: "Parking location not found" });
    }

    const slot = await findBestAvailableSlot(location._id);
    if (!slot) {
      return res.status(404).json({ success: false, message: "No available parking slots" });
    }

    return res.json({
      success: true,
      slot,
      reason: "Quickest available slot",
    });
  } catch (error) {
    console.error("Best match error:", error);
    return res.status(500).json({ success: false, message: "Unable to determine the best match" });
  }
});

app.post("/api/parking/:locationId/slots", async (req, res) => {
  try {
    if (!isMongoReady()) {
      return sendDatabaseError(res);
    }

    const { slotNumber, type, status, vehicleNumber } = req.body;
    const location = await ParkingLocation.findById(req.params.locationId);
    if (!location) {
      return res.status(404).json({ success: false, message: "Parking location not found" });
    }

    if (!slotNumber) {
      return res.status(400).json({ success: false, message: "Slot number is required" });
    }

    const slot = await ParkingSlot.create({
      locationId: location._id,
      slotNumber,
      type: type || "standard",
      status: ["available", "reserved", "occupied"].includes(status) ? status : "available",
      vehicleNumber: vehicleNumber || "",
    });

    location.totalSlots += 1;
    if (slot.status === "available") {
      location.availableSlots += 1;
    }
    location.status = locationStatusFromAvailability(location.availableSlots, location.totalSlots);
    await location.save();

    return res.status(201).json({ success: true, slot });
  } catch (error) {
    console.error("Create slot error:", error);
    return res.status(500).json({ success: false, message: "Unable to add slot" });
  }
});

app.put("/api/parking/slot/:slotId/status", async (req, res) => {
  try {
    if (!isMongoReady()) {
      return sendDatabaseError(res);
    }

    const { status } = req.body;
    if (!status || !["available", "reserved", "occupied", "waiting"].includes(status)) {
      return res.status(400).json({ success: false, message: "Invalid slot status" });
    }

    const slot = await ParkingSlot.findById(req.params.slotId);
    if (!slot) {
      return res.status(404).json({ success: false, message: "Slot not found" });
    }

    slot.status = status;
    await slot.save();
    await syncLocationAvailability(slot.locationId);

    return res.json({ success: true, slot });
  } catch (error) {
    console.error("Update slot status error:", error);
    return res.status(500).json({ success: false, message: "Unable to update slot status" });
  }
});

app.post("/api/parking/slots/:slotId/reserve", async (req, res) => {
  try {
    if (!isMongoReady()) {
      return sendDatabaseError(res);
    }

    const { userId } = req.body;
    if (!userId) {
      return res.status(400).json({ success: false, message: "User is required to reserve a slot" });
    }

    if (!mongoose.isValidObjectId(req.params.slotId) || !mongoose.isValidObjectId(userId)) {
      return res.status(400).json({ success: false, message: "Invalid reservation request" });
    }

    const existingSlot = await ParkingSlot.findById(req.params.slotId);
    if (!existingSlot) {
      return res.status(404).json({ success: false, message: "Slot not found" });
    }

    const user = await User.findById(userId);
    if (!user) {
      return res.status(404).json({ success: false, message: "User not found" });
    }

    const reservedAt = new Date();
    const slot = await ParkingSlot.findOneAndUpdate(
      { _id: existingSlot._id, status: "available" },
      {
        $set: {
          status: "reserved",
          reservedBy: user._id,
          reservedAt,
          occupiedBy: null,
          occupiedAt: null,
        },
      },
      { new: true }
    );

    if (!slot) {
      return res.status(409).json({ success: false, message: "Parking slot is no longer available." });
    }

    let reservation;
    try {
      reservation = await Reservation.create({
      userId: user._id,
      userEmail: user.email,
      userName: user.name,
      locationId: slot.locationId,
      slotId: slot._id,
      status: "active",
      reservedAt,
      expiresAt: new Date(Date.now() + 5 * 60 * 1000),
      });
    } catch (reservationError) {
      await ParkingSlot.updateOne({ _id: slot._id, reservedBy: user._id }, { $set: { status: "available", reservedBy: null, reservedAt: null } });
      throw reservationError;
    }
    await syncLocationAvailability(slot.locationId);

    return res.json({
      success: true,
      message: "Parking slot reserved successfully",
      slot,
      reservation,
    });
  } catch (error) {
    console.error("Reserve slot error:", error);
    return res.status(500).json({ success: false, message: "Reservation failed. Please try again." });
  }
});

app.post("/api/parking/slots/:slotId/cancel", async (req, res) => {
  try {
    if (!isMongoReady()) {
      return sendDatabaseError(res);
    }

    const { userId } = req.body;
    if (!userId || !mongoose.isValidObjectId(userId)) {
      return res.status(400).json({ success: false, message: "A valid user is required to cancel a reservation" });
    }
    const slot = await ParkingSlot.findById(req.params.slotId);
    if (!slot) {
      return res.status(404).json({ success: false, message: "Slot not found" });
    }

    if (slot.status === "reserved" && String(slot.reservedBy) !== String(userId)) {
      return res.status(403).json({ success: false, message: "Only the user who made this reservation can cancel it" });
    }

    if (slot.status === "reserved") {
      slot.status = "available";
      slot.reservedBy = null;
      slot.reservedAt = null;
      await slot.save();
    }

    if (userId) {
      await Reservation.updateMany(
        { slotId: slot._id, userId, status: "active" },
        { status: "cancelled" }
      );
    }

    await syncLocationAvailability(slot.locationId);
    return res.json({ success: true, message: "Reservation cancelled", slot });
  } catch (error) {
    console.error("Cancel reserve error:", error);
    return res.status(500).json({ success: false, message: "Unable to cancel reservation" });
  }
});

app.post("/api/parking/slots/:slotId/occupy", async (req, res) => {
  try {
    if (!isMongoReady()) {
      return sendDatabaseError(res);
    }

    const { userId } = req.body;
    const slot = await ParkingSlot.findById(req.params.slotId);
    if (!slot) {
      return res.status(404).json({ success: false, message: "Slot not found" });
    }

    if (!["available", "reserved"].includes(slot.status)) {
      return res.status(409).json({ success: false, message: "Only available or reserved slots can be marked occupied" });
    }

    slot.status = "occupied";
    slot.occupiedBy = userId || slot.reservedBy || null;
    slot.occupiedAt = new Date();
    slot.reservedBy = null;
    slot.reservedAt = null;
    await slot.save();
    await syncLocationAvailability(slot.locationId);

    return res.json({ success: true, message: "Slot marked occupied", slot });
  } catch (error) {
    console.error("Occupy slot error:", error);
    return res.status(500).json({ success: false, message: "Unable to mark slot occupied" });
  }
});

app.post("/api/parking/slots/:slotId/release", async (req, res) => {
  try {
    if (!isMongoReady()) {
      return sendDatabaseError(res);
    }

    const slot = await ParkingSlot.findById(req.params.slotId);
    if (!slot) {
      return res.status(404).json({ success: false, message: "Slot not found" });
    }

    if (!["occupied", "waiting"].includes(slot.status)) {
      return res.status(409).json({ success: false, message: "Only occupied or waiting slots can be released" });
    }

    slot.status = "available";
    slot.occupiedBy = null;
    slot.occupiedAt = null;
    slot.estimatedFreeAt = null;
    slot.waitingRequestedBy = null;
    await slot.save();
    await syncLocationAvailability(slot.locationId);

    return res.json({ success: true, message: "Slot released", slot });
  } catch (error) {
    console.error("Release slot error:", error);
    return res.status(500).json({ success: false, message: "Unable to release slot" });
  }
});

app.post("/api/parking/slots/:slotId/waiting", async (req, res) => {
  try {
    if (!isMongoReady()) {
      return sendDatabaseError(res);
    }

    const { userId } = req.body;
    if (!userId) {
      return res.status(400).json({ success: false, message: "User is required for a waiting request" });
    }

    const slot = await ParkingSlot.findById(req.params.slotId);
    if (!slot) {
      return res.status(404).json({ success: false, message: "Slot not found" });
    }

    if (slot.waitingRequestedBy && slot.waitingRequestedBy.toString() === String(userId)) {
      return res.status(409).json({ success: false, message: "Waiting request already exists for this user" });
    }

    if (!["occupied", "waiting"].includes(slot.status)) {
      return res.status(409).json({ success: false, message: "This slot is not eligible for waiting" });
    }

    slot.status = "waiting";
    slot.waitingRequestedBy = userId;
    slot.estimatedFreeAt = slot.estimatedFreeAt || new Date(Date.now() + 10 * 60 * 1000);
    await slot.save();

    return res.json({
      success: true,
      message: "Waiting request created",
      estimatedFreeAt: slot.estimatedFreeAt,
      slot,
    });
  } catch (error) {
    console.error("Waiting request error:", error);
    return res.status(500).json({ success: false, message: "Unable to create waiting request" });
  }
});

app.post("/api/reservations", async (req, res) => {
  try {
    if (!isMongoReady()) {
      return sendDatabaseError(res);
    }

    const { userId, locationId, slotId, startTime, endTime } = req.body;
    if (!userId || !locationId || !slotId) {
      return res.status(400).json({ success: false, message: "Missing reservation details" });
    }

    const slot = await ParkingSlot.findById(slotId);
    if (!slot) {
      return res.status(404).json({ success: false, message: "Slot not found" });
    }

    if (slot.locationId.toString() !== locationId) {
      return res.status(400).json({ success: false, message: "Slot does not belong to this parking location" });
    }

    if (slot.status !== "available") {
      return res.status(409).json({ success: false, message: "Slot is already reserved or occupied" });
    }

    const user = await User.findById(userId);
    if (!user) {
      return res.status(404).json({ success: false, message: "User not found" });
    }

    const reservation = await Reservation.create({
      userId: user._id,
      userEmail: user.email,
      userName: user.name,
      locationId,
      slotId,
      status: "active",
      reservedAt: startTime ? new Date(startTime) : new Date(),
      expiresAt: endTime ? new Date(endTime) : new Date(Date.now() + 5 * 60 * 1000),
    });

    slot.status = "reserved";
    slot.reservedBy = user._id;
    slot.reservedAt = reservation.reservedAt;
    await slot.save();
    await syncLocationAvailability(locationId);

    return res.status(201).json({ success: true, reservation });
  } catch (error) {
    console.error("Create reservation error:", error);
    return res.status(500).json({ success: false, message: "Unable to create reservation" });
  }
});

app.get("/api/reservations/user/:userId", async (req, res) => {
  try {
    if (!isMongoReady()) {
      return sendDatabaseError(res);
    }

    const reservations = await Reservation.find({ userId: req.params.userId }).sort({ createdAt: -1 });
    return res.json({ success: true, reservations });
  } catch (error) {
    console.error("Get reservations error:", error);
    return res.status(500).json({ success: false, message: "Unable to fetch reservations" });
  }
});

app.put("/api/reservations/:id/cancel", async (req, res) => {
  try {
    if (!isMongoReady()) {
      return sendDatabaseError(res);
    }

    const reservation = await Reservation.findById(req.params.id);
    if (!reservation) {
      return res.status(404).json({ success: false, message: "Reservation not found" });
    }

    reservation.status = "cancelled";
    await reservation.save();

    const slot = await ParkingSlot.findById(reservation.slotId);
    if (slot && slot.status === "reserved") {
      slot.status = "available";
      await slot.save();
    }

    await syncLocationAvailability(reservation.locationId);

    return res.json({ success: true, reservation });
  } catch (error) {
    console.error("Cancel reservation error:", error);
    return res.status(500).json({ success: false, message: "Unable to cancel reservation" });
  }
});

app.post("/api/sessions/start", async (req, res) => {
  try {
    if (!isMongoReady()) {
      return sendDatabaseError(res);
    }

    const { userId, locationId, slotId } = req.body;
    if (!userId || !locationId || !slotId) {
      return res.status(400).json({ success: false, message: "Missing session details" });
    }

    if (![userId, locationId, slotId].every((id) => mongoose.isValidObjectId(id))) {
      return res.status(400).json({ success: false, message: "Invalid session details" });
    }

    const user = await User.findById(userId);
    if (!user) return res.status(404).json({ success: false, message: "User not found" });

    const slot = await ParkingSlot.findOneAndUpdate(
      {
        _id: slotId,
        locationId,
        $or: [
          { status: "available" },
          { status: "reserved", reservedBy: user._id },
        ],
      },
      {
        $set: {
          status: "occupied",
          occupiedBy: user._id,
          occupiedAt: new Date(),
          reservedBy: null,
          reservedAt: null,
        },
      },
      { new: true }
    );
    if (!slot) {
      return res.status(409).json({ success: false, message: "This slot is no longer available for check-in" });
    }

    await Reservation.updateMany({ slotId: slot._id, userId: user._id, status: "active" }, { status: "completed" });
    await syncLocationAvailability(slot.locationId);

    const session = await ParkingSession.create({
      userId,
      locationId,
      slotId,
      entryTime: new Date(),
      status: "active",
      duration: 0,
      amount: 0,
    });

    return res.status(201).json({ success: true, session });
  } catch (error) {
    console.error("Start session error:", error);
    return res.status(500).json({ success: false, message: "Unable to start parking session" });
  }
});

app.post("/api/sessions/end", async (req, res) => {
  try {
    if (!isMongoReady()) {
      return sendDatabaseError(res);
    }

    const { sessionId, userId, slotId } = req.body;
    let session = null;

    if (sessionId) {
      session = await ParkingSession.findById(sessionId);
    } else if (userId && slotId) {
      session = await ParkingSession.findOne({ userId, slotId, status: "active" }).sort({ createdAt: -1 });
    }

    if (!session) {
      return res.status(404).json({ success: false, message: "Active session not found" });
    }

    const exitTime = new Date();
    const durationMinutes = Math.max(1, Math.round((exitTime - new Date(session.entryTime)) / 60000));
    const amount = Math.max(20, Math.ceil(durationMinutes / 60) * 20);

    session.exitTime = exitTime;
    session.duration = durationMinutes;
    session.amount = amount;
    session.status = "completed";
    await session.save();

    const slot = await ParkingSlot.findById(session.slotId);
    if (slot) {
      slot.status = "available";
      slot.occupiedBy = null;
      slot.occupiedAt = null;
      slot.reservedBy = null;
      slot.reservedAt = null;
      await slot.save();
    }

    await syncLocationAvailability(session.locationId);

    return res.json({
      success: true,
      duration: durationMinutes,
      amount,
      status: "completed",
      session,
    });
  } catch (error) {
    console.error("End session error:", error);
    return res.status(500).json({ success: false, message: "Unable to end parking session" });
  }
});

app.post("/api/payment/create", async (req, res) => {
  try {
    if (!isMongoReady()) {
      return sendDatabaseError(res);
    }

    const { userId, reservationId, amount } = req.body;
    if (!userId || !amount) {
      return res.status(400).json({ success: false, message: "User and amount are required" });
    }

    const payment = await Payment.create({
      userId,
      reservationId: reservationId || null,
      amount: Number(amount),
      paymentStatus: "pending",
      paymentMethod: "demo",
      transactionId: `DEMO-${Date.now()}`,
    });

    return res.status(201).json({ success: true, payment });
  } catch (error) {
    console.error("Create payment error:", error);
    return res.status(500).json({ success: false, message: "Unable to create demo payment" });
  }
});

app.post("/api/payment/verify", async (req, res) => {
  try {
    if (!isMongoReady()) {
      return sendDatabaseError(res);
    }

    const { paymentId, reservationId } = req.body;
    if (!paymentId && !reservationId) {
      return res.status(400).json({ success: false, message: "Payment ID or reservation ID is required" });
    }

    const payment = paymentId
      ? await Payment.findById(paymentId)
      : await Payment.findOne({ reservationId });

    if (!payment) {
      return res.status(404).json({ success: false, message: "Payment record not found" });
    }

    payment.paymentStatus = "successful";
    await payment.save();

    return res.json({
      success: true,
      message: "Demo payment verified successfully",
      payment,
    });
  } catch (error) {
    console.error("Verify payment error:", error);
    return res.status(500).json({ success: false, message: "Unable to verify payment" });
  }
});

mongoose
  .connect(process.env.MONGO_URI || "", {
    serverSelectionTimeoutMS: 10000,
  })
  .then(async () => {
    console.log("MongoDB connected");
    await seedParkingData();
  })
  .catch((error) => {
    console.error("MongoDB connection error:", error.message);
  });

app.listen(PORT, () => {
  console.log(`Backend running on http://localhost:${PORT}`);
});
