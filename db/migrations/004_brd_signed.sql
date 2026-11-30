IF COL_LENGTH(N'dbo.business_requests', N'brd_signed') IS NULL
  ALTER TABLE dbo.business_requests
    ADD brd_signed BIT NOT NULL CONSTRAINT DF_br_brd_signed DEFAULT 0;
GO
