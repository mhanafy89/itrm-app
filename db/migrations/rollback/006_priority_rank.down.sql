IF EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'UX_br_bu_priority_rank' AND object_id = OBJECT_ID(N'dbo.business_requests'))
  DROP INDEX UX_br_bu_priority_rank ON dbo.business_requests;
GO

IF EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = N'CK_br_priority_rank' AND parent_object_id = OBJECT_ID(N'dbo.business_requests'))
  ALTER TABLE dbo.business_requests DROP CONSTRAINT CK_br_priority_rank;
GO

IF COL_LENGTH(N'dbo.business_requests', N'priority_rank') IS NOT NULL
  ALTER TABLE dbo.business_requests DROP COLUMN priority_rank;
GO
