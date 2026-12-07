-- Ensure Priority Rank can be unset on databases created with an older constraint.
IF OBJECT_ID(N'dbo.business_requests', N'U') IS NOT NULL
  AND COL_LENGTH(N'dbo.business_requests', N'priority_rank') IS NOT NULL
BEGIN
  IF EXISTS (
    SELECT 1 FROM sys.check_constraints
    WHERE name = N'CK_br_priority_rank'
      AND parent_object_id = OBJECT_ID(N'dbo.business_requests')
  )
    ALTER TABLE dbo.business_requests DROP CONSTRAINT CK_br_priority_rank;

  ALTER TABLE dbo.business_requests
    ADD CONSTRAINT CK_br_priority_rank CHECK (priority_rank IS NULL OR priority_rank >= 1);
END;
GO
