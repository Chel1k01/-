CREATE TABLE "CrmRoleAccess" (
  "role" "Role" NOT NULL,
  "sections" TEXT[] NOT NULL,
  "version" INTEGER NOT NULL DEFAULT 1,

  CONSTRAINT "CrmRoleAccess_pkey" PRIMARY KEY ("role"),
  CONSTRAINT "CrmRoleAccess_staff_role" CHECK ("role" <> 'CLIENT')
);
