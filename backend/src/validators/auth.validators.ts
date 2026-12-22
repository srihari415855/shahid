import { z } from 'zod';

export const ROLES = ['FARMER', 'BUYER', 'CONSUMER'] as const;
export type UserRole = (typeof ROLES)[number];

export const BUYER_CATEGORIES = [
  'RETAILER',
  'WHOLESALER',
  'HOTEL',
  'PROCESSOR',
  'INSTITUTION',
  'OTHER',
] as const;

const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters long.')
  .max(128, 'Password must not exceed 128 characters.')
  .regex(/[A-Z]/, 'Password must include at least one uppercase letter.')
  .regex(/[a-z]/, 'Password must include at least one lowercase letter.')
  .regex(/[0-9]/, 'Password must include at least one number.')
  .regex(/[^A-Za-z0-9]/, 'Password must include at least one special character.');

const phoneSchema = z
  .string()
  .trim()
  .regex(/^\+?[0-9]{10,15}$/, 'Enter a valid 10 to 15 digit mobile number.');

const baseRegistrationSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name is required.').max(100),
  email: z.string().trim().toLowerCase().email('Enter a valid email address.'),
  password: passwordSchema,
  confirmPassword: z.string(),
  acceptTerms: z.literal(true, {
    errorMap: () => ({ message: 'You must accept the Terms and Conditions.' }),
  }),
  acceptPrivacy: z.literal(true, {
    errorMap: () => ({ message: 'You must accept the Privacy Policy.' }),
  }),
});

export const farmerRegisterSchema = baseRegistrationSchema
  .extend({
    phone: phoneSchema,
    farmName: z.string().trim().max(120).optional(),
    city: z.string().trim().min(2, 'City is required.').max(80),
    district: z.string().trim().min(2, 'District is required.').max(80),
    state: z.string().trim().min(2, 'State is required.').max(80),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match.',
    path: ['confirmPassword'],
  });

export const buyerRegisterSchema = baseRegistrationSchema
  .extend({
    phone: phoneSchema,
    businessName: z.string().trim().min(2, 'Business or organization name is required.').max(150),
    buyerCategory: z.enum(BUYER_CATEGORIES),
    contactPerson: z.string().trim().min(2, 'Authorized contact person is required.').max(100),
    businessLocation: z.string().trim().min(2, 'Business location is required.').max(150),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match.',
    path: ['confirmPassword'],
  });

export const consumerRegisterSchema = baseRegistrationSchema
  .extend({
    phone: phoneSchema.optional().or(z.literal('')),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match.',
    path: ['confirmPassword'],
  });

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email address.'),
  password: z.string().min(1, 'Password is required.'),
  portal: z.enum(ROLES),
  rememberMe: z.boolean().optional().default(false),
});

export const verifyEmailSchema = z.object({
  token: z.string().trim().min(10, 'Verification token is required.'),
});

export const resendVerificationSchema = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email address.'),
});

export const forgotPasswordSchema = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email address.'),
});

export const resetPasswordSchema = z
  .object({
    token: z.string().trim().min(10, 'Reset token is required.'),
    password: passwordSchema,
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match.',
    path: ['confirmPassword'],
  });

export const farmerOnboardingSchema = z.object({
  farmName: z.string().trim().min(2, 'Farm name is required.').max(120),
  city: z.string().trim().min(2, 'City is required.').max(80),
  district: z.string().trim().min(2, 'District is required.').max(80),
  state: z.string().trim().min(2, 'State is required.').max(80),
});

export const buyerOnboardingSchema = z
  .object({
    businessName: z.string().trim().min(2).max(150),
    buyerCategory: z.enum(BUYER_CATEGORIES),
    contactPerson: z.string().trim().min(2).max(100),
    businessLocation: z.string().trim().min(2).max(150),
    preferredRegions: z.string().trim().max(250).optional(),
    produceCategories: z.string().trim().max(250).optional(),
    minQuantity: z.number().nonnegative().optional().nullable(),
    maxQuantity: z.number().positive().optional().nullable(),
    preferredUnit: z.string().trim().max(30).optional(),
    qualityRequirements: z.string().trim().max(250).optional(),
    supplyFrequency: z.string().trim().max(80).optional(),
  })
  .refine(
    (data) =>
      data.minQuantity == null ||
      data.maxQuantity == null ||
      data.minQuantity <= data.maxQuantity,
    {
      message: 'Minimum quantity cannot exceed maximum quantity.',
      path: ['maxQuantity'],
    }
  );

export const consumerOnboardingSchema = z.object({
  preferredLocation: z.string().trim().max(150).optional(),
});
