-- Staff Management: DEXA clinician as a first-class staff role
ALTER TYPE "UserRole" ADD VALUE IF NOT EXISTS 'DEXA_CLINICIAN';
