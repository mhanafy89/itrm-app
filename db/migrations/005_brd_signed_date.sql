IF COL_LENGTH(N'dbo.business_requests', N'brd_signed_date') IS NULL
  ALTER TABLE dbo.business_requests ADD brd_signed_date DATE NULL;
GO
