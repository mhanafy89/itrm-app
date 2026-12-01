-- Business priority rank: 1 = highest, unique within a business unit (blank allowed, any number of times).
IF COL_LENGTH(N'dbo.business_requests', N'priority_rank') IS NULL
  ALTER TABLE dbo.business_requests ADD priority_rank INT NULL;
GO

IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = N'CK_br_priority_rank' AND parent_object_id = OBJECT_ID(N'dbo.business_requests'))
  ALTER TABLE dbo.business_requests ADD CONSTRAINT CK_br_priority_rank CHECK (priority_rank IS NULL OR priority_rank >= 1);
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'UX_br_bu_priority_rank' AND object_id = OBJECT_ID(N'dbo.business_requests'))
  CREATE UNIQUE INDEX UX_br_bu_priority_rank ON dbo.business_requests(business_unit_id, priority_rank)
    WHERE business_unit_id IS NOT NULL AND priority_rank IS NOT NULL;
GO
