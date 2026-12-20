const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const ROLES = ['ADMIN', 'BUSINESS', 'CHARITY', 'CUSTOMER'];

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: [true, 'Name is required'], trim: true },
    email: {
      type: String,
      required: [true, 'Email is required'],
      unique: true,
      lowercase: true,
      trim: true,
      match: [/^\S+@\S+\.\S+$/, 'Please provide a valid email'],
    },
    // select:false => the hash is never returned unless we explicitly ask for it.
    // Accounts created through Google sign-in have no password at all.
    password: {
      type: String,
      required: [
        function () {
          return !this.googleId;
        },
        'Password is required',
      ],
      minlength: 6,
      select: false,
    },
    googleId: { type: String, unique: true, sparse: true },
    picture: { type: String, trim: true },

    role: { type: String, enum: ROLES, default: 'CUSTOMER' },
    phone: { type: String, trim: true },
    address: { type: String, trim: true },
    city: { type: String, trim: true },

    // BUSINESS: shop / restaurant name. CHARITY: organisation name.
    organizationName: { type: String, trim: true },
    // CHARITY only: official registration number shown to the admin for approval
    registrationNumber: { type: String, trim: true },
    // CHARITY only: link to the registration document (admin reviews it)
    documentUrl: { type: String, trim: true },

    // BUSINESS / CHARITY: coordinates, used for "nearby" distance and charity matching. Optional.
    latitude: { type: Number, min: -90, max: 90 },
    longitude: { type: Number, min: -180, max: 180 },

    // CHARITY starts PENDING and must be approved by an ADMIN. Everyone else is APPROVED.
    // isApproved is the quick boolean the guards read; it always matches verificationStatus.
    verificationStatus: { type: String, enum: ['PENDING', 'APPROVED', 'REJECTED'], default: 'APPROVED' },
    isApproved: { type: Boolean, default: true },
    rejectionReason: { type: String, trim: true },
    isActive: { type: Boolean, default: true },

    // CUSTOMER only: eligibility for the Rs-50 "rescue price" food (people who cannot afford meals).
    // NONE -> apply -> PENDING -> admin -> APPROVED or REJECTED
    communityStatus: { type: String, enum: ['NONE', 'PENDING', 'APPROVED', 'REJECTED'], default: 'NONE' },
    communityReason: { type: String, trim: true }, // why the person applies
    communityReference: { type: String, trim: true }, // e.g. a referring charity or ID reference
    communityNote: { type: String, trim: true }, // admin's note on rejection
    communityReviewedAt: Date,

    // BUSINESS only: the standing agreement that lets Roti Bank donate unsold food automatically.
    donationAgreement: {
      autoDonate: { type: Boolean, default: false },
      acceptedAt: Date,
      version: String,
    },
  },
  { timestamps: true }
);

// Hash the password automatically whenever it is created or changed.
userSchema.pre('save', async function (next) {
  if (!this.isModified('password') || !this.password) return next();
  this.password = await bcrypt.hash(this.password, 10);
  next();
});

userSchema.methods.comparePassword = function (plain) {
  if (!this.password) return Promise.resolve(false); // Google-only account
  return bcrypt.compare(plain, this.password);
};

// Safe public shape of a user (never includes password)
userSchema.methods.toPublic = function () {
  return {
    id: this._id,
    name: this.name,
    email: this.email,
    role: this.role,
    picture: this.picture,
    phone: this.phone,
    address: this.address,
    city: this.city,
    organizationName: this.organizationName,
    registrationNumber: this.registrationNumber,
    documentUrl: this.documentUrl,
    latitude: this.latitude,
    longitude: this.longitude,
    verificationStatus: this.verificationStatus,
    isApproved: this.isApproved,
    rejectionReason: this.rejectionReason,
    communityStatus: this.role === 'CUSTOMER' ? this.communityStatus : undefined,
    communityNote: this.role === 'CUSTOMER' ? this.communityNote : undefined,
    donationAgreement: this.role === 'BUSINESS' ? this.donationAgreement : undefined,
    googleLinked: !!this.googleId,
    isActive: this.isActive,
    createdAt: this.createdAt,
  };
};

module.exports = mongoose.model('User', userSchema);
module.exports.ROLES = ROLES;
