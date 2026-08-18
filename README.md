# 🚗 ParkGuardian

### Smart Parking Management System

ParkGuardian is a smart parking management platform designed to help users find available parking spaces, reserve parking slots, monitor live parking availability, and securely complete parking payments.

---

## 📌 About the Project

ParkGuardian provides a simple and intelligent solution for managing parking spaces.

Users can:

- 🔍 Search for parking locations
- 🗺️ View parking locations on Google Maps
- 🅿️ Check available parking slots
- 📍 Find nearby parking
- 🎯 Select a specific parking slot
- 📅 Reserve a parking slot
- ⏳ Join a waiting list when slots are unavailable
- 💳 Pay parking charges using Razorpay
- 🔐 Login using Google Authentication
- 👤 Manage their profile
- 🚘 Track their active parking session
- 🚪 Complete the parking exit process

---

## ✨ Features

### 🗺️ Smart Parking Map

- Google Maps integration
- Location-based parking search
- Automatic map positioning
- Parking location markers
- Search by city, district, or state

### 🅿️ Live Parking Availability

Displays real-time parking information:

- Available slots
- Occupied slots
- Waiting slots
- Reserved slots
- Total parking capacity

### 🎯 Parking Slot Selection

Users can view the parking layout and select an available slot.

Each slot displays its current status:

- 🟢 Available
- 🔴 Occupied
- 🟡 Waiting
- 🔵 Reserved

### 📅 Reservation System

Users can:

1. Select a parking location
2. View available slots
3. Select a slot
4. Reserve the slot
5. Receive reservation information

### ⏳ Waiting List

If parking is full, users can request a waiting slot.

The system provides an estimated time when a slot may become available.

### 💳 Razorpay Payment

ParkGuardian supports secure online parking payments using Razorpay.

Payment flow:

```text
Parking Session
       ↓
Calculate Parking Charge
       ↓
Create Payment Order
       ↓
Razorpay Checkout
       ↓
Payment Verification
       ↓
Update Database
       ↓
Generate Exit Pass
🔐 Google Authentication
Users can securely sign in using their Google account.
User information includes:
- Name
- Email
- Profile picture
- Google account ID
👤 User Profile
The profile section displays:
- Profile picture
- User name
- Gmail address
- Active parking session
- Parked slot
- Expected ending time

                ┌─────────────────────┐
                │      User           │
                └──────────┬──────────┘
                           │
                           ▼
                ┌─────────────────────┐
                │   React Frontend    │
                │    ParkGuardian     │
                └──────────┬──────────┘
                           │
                           ▼
                ┌─────────────────────┐
                │    Backend API      │
                │    Node.js/Express  │
                └──────────┬──────────┘
                           │
              ┌────────────┼────────────┐
              ▼            ▼            ▼
        ┌──────────┐ ┌──────────┐ ┌───────────┐
        │ Database │ │  Google  │ │ Razorpay  │
        │          │ │   Maps   │ │  Payment  │

Login
  ↓
Search Location
  ↓
View Parking Locations
  ↓
Select Parking
  ↓
View Available Slots
  ↓
Select Slot
  ↓
Reserve Slot
  ↓
Parking Session
  ↓
Exit
  ↓
Calculate Payment
  ↓
Razorpay Payment
  ↓
Payment Verification
  ↓
Exit Pass
        └──────────┘ └──────────┘ └───────────┘
