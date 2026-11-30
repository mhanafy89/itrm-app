-- Remove configuration used only by the retired time-based SLA calculation.
-- Preserve Stage SLA fields (stage order, pipeline flag, effort, priority factor,
-- status mapping, and engine settings).

IF OBJECT_ID(N'dbo.sla_categories', N'U') IS NOT NULL
  DROP TABLE dbo.sla_categories;
GO

DECLARE @constraint sysname, @table sysname, @sql nvarchar(max);
DECLARE old_sla_constraints CURSOR LOCAL FAST_FORWARD FOR
  SELECT OBJECT_NAME(dc.parent_object_id), dc.name
  FROM sys.default_constraints dc
  JOIN sys.columns c ON c.object_id = dc.parent_object_id AND c.column_id = dc.parent_column_id
  WHERE (dc.parent_object_id = OBJECT_ID(N'dbo.sla_stages') AND c.name IN (N'br_days', N'incident_days'))
     OR (dc.parent_object_id = OBJECT_ID(N'dbo.sla_priorities') AND c.name IN (N'response_hours', N'update_days'));
OPEN old_sla_constraints;
  FETCH NEXT FROM old_sla_constraints INTO @table, @constraint;
WHILE @@FETCH_STATUS = 0
BEGIN
  SET @sql = N'ALTER TABLE dbo.' + QUOTENAME(@table) + N' DROP CONSTRAINT ' + QUOTENAME(@constraint);
  EXEC sp_executesql @sql;
  FETCH NEXT FROM old_sla_constraints INTO @table, @constraint;
END;
CLOSE old_sla_constraints;
DEALLOCATE old_sla_constraints;
GO

IF COL_LENGTH(N'dbo.sla_stages', N'br_days') IS NOT NULL
  ALTER TABLE dbo.sla_stages DROP COLUMN br_days;
IF COL_LENGTH(N'dbo.sla_stages', N'incident_days') IS NOT NULL
  ALTER TABLE dbo.sla_stages DROP COLUMN incident_days;
IF COL_LENGTH(N'dbo.sla_priorities', N'response_hours') IS NOT NULL
  ALTER TABLE dbo.sla_priorities DROP COLUMN response_hours;
IF COL_LENGTH(N'dbo.sla_priorities', N'update_days') IS NOT NULL
  ALTER TABLE dbo.sla_priorities DROP COLUMN update_days;
GO
