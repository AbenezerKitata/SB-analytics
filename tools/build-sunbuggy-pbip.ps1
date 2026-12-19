<#
.SYNOPSIS
    SunBuggy Power BI - generates the combined PBIP model + topic reports.

.DESCRIPTION
    Reads the Desktop-saved template.pbip dialect, then generates:
      sunbuggy.pbip
      sunbuggy.SemanticModel/          (combined model, all five topics)
      employee-tips.Report/
      repair-schedule.Report/
      parts-ordered.Report/
      vehicle-telematics.Report/
      employee-scheduling.Report/

    Data partitions use the exact single-file Csv.Document pattern Desktop
    wrote for fact_tips. Shared dimensions are emitted once.
    Visuals are generated in the template's PBIR 2.16.0 shapes.

    NOTE ON THEME: #FDF510 failed the dataviz palette validator (too close to
    white for a series color; contrast 1.15:1). Revised validated sequence:
    orange #f47230, aqua #00b894, blue #257de0. Yellow is retained only as a
    labelled highlight/accent, never as an unlabelled series color.

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File .\tools\build-sunbuggy-pbip.ps1
#>
$ErrorActionPreference = 'Stop'
$Root = 'C:\Users\Donkey\projects\powerbi'
$ModelName = 'sunbuggy'
$ModelDir = Join-Path $Root "$ModelName.SemanticModel"
$DefDir = Join-Path $ModelDir 'definition'
$TablesDir = Join-Path $DefDir 'tables'

function New-GuidStr { [guid]::NewGuid().ToString() }
function Write-Utf8($Path, $Text) {
    $dir = Split-Path $Path -Parent
    if ($dir -and -not (Test-Path $dir)) { New-Item -ItemType Directory -Force -Path $dir | Out-Null }
    # Power BI PBIP/TMDL/PBIR requires UTF-8 WITHOUT BOM. Windows PowerShell 5.1
    # Set-Content -Encoding UTF8 writes a BOM, which Desktop rejects.
    $utf8NoBom = New-Object System.Text.UTF8Encoding $false
    [System.IO.File]::WriteAllText($Path, [string]$Text, $utf8NoBom)
}
function T($n) { "`t" * $n }

# ---------------------------------------------------------------------------
# Table registry: TableName -> Topic folder + explicit column spec.
# Type codes: i=int64, d=double, s=string, dt=dateTime, b=boolean
# ---------------------------------------------------------------------------
function C($Name, $Kind) { [pscustomobject]@{ Name=$Name; Kind=$Kind } }

$Tables = [ordered]@{}
function Add-Table($Name, $Topic, $Cols, $Pk=$null) {
    $Tables[$Name] = @{ Name=$Name; Topic=$Topic; Columns=$Cols; Pk=$Pk }
}

Add-Table 'fact_tips' 'employee-tips' @(
    (C 'TipID' 'i'),(C 'TipDateTime' 'dt'),(C 'DateID' 'i'),(C 'BookingRef' 's'),(C 'PartySize' 'i'),
    (C 'LocationID' 'i'),(C 'TourID' 'i'),(C 'VehicleID' 'i'),(C 'EmployeeID' 'i'),(C 'RoleID' 'i'),
    (C 'PaymentMethodID' 'i'),(C 'TipSourceID' 'i'),(C 'TicketRevenueUSD' 'd'),(C 'TipAmountUSD' 'd'),
    (C 'TipPercentage' 'd'),(C 'IsPooledTip' 'i'),(C 'PoolName' 's'),(C 'CustomerRating' 'i')
) 'TipID'
Add-Table 'dim_payment_method' 'employee-tips' @((C 'PaymentMethodID' 'i'),(C 'PaymentMethodName' 's'),(C 'ProcessingNote' 's')) 'PaymentMethodID'
Add-Table 'dim_tip_policy' 'employee-tips' @((C 'PolicyID' 'i'),(C 'LocationID' 'i'),(C 'EffectiveYear' 'i'),(C 'PoolContributionPct' 'd'),(C 'Notes' 's')) 'PolicyID'
Add-Table 'dim_tip_source' 'employee-tips' @((C 'TipSourceID' 'i'),(C 'TipSourceName' 's'),(C 'IsPooledFlag' 'i'),(C 'Description' 's')) 'TipSourceID'

Add-Table 'fact_work_orders' 'repair-schedule' @(
    (C 'WorkOrderID' 'i'),(C 'WorkOrderNumber' 's'),(C 'VehicleID' 'i'),(C 'LocationID' 'i'),(C 'TechnicianID' 'i'),
    (C 'WorkTypeID' 'i'),(C 'PriorityID' 'i'),(C 'RepairCategoryID' 'i'),(C 'FailureCodeID' 'i'),(C 'StatusID' 'i'),
    (C 'ShiftID' 'i'),(C 'ReportedDateID' 'i'),(C 'StartDateID' 'i'),(C 'CompletionDateID' 'i'),
    (C 'ReportedDateTime' 'dt'),(C 'StartDateTime' 'dt'),(C 'CompletionDateTime' 'dt'),
    (C 'ScheduledHours' 'd'),(C 'ActualLaborHours' 'd'),(C 'LaborCostUSD' 'd'),(C 'DowntimeHours' 'd'),
    (C 'PartsCostUSD' 'd'),(C 'TotalCostUSD' 'd'),(C 'OdometerHoursAtStart' 'd'),
    (C 'WarrantyClaimFlag' 'i'),(C 'CustomerImpactFlag' 'i'),(C 'RootCause' 's'),(C 'ResolutionNotes' 's'),(C 'SourceSystem' 's')
) 'WorkOrderID'
Add-Table 'dim_failure_code' 'repair-schedule' @((C 'FailureCodeID' 'i'),(C 'FailureCode' 's'),(C 'FailureDescription' 's'),(C 'TypicalRepairCategoryID' 'i')) 'FailureCodeID'
Add-Table 'dim_priority' 'repair-schedule' @((C 'PriorityID' 'i'),(C 'PriorityName' 's'),(C 'PriorityRank' 'i'),(C 'TargetResponseHours' 'i')) 'PriorityID'
Add-Table 'dim_repair_category' 'repair-schedule' @((C 'RepairCategoryID' 'i'),(C 'RepairCategoryName' 's'),(C 'Description' 's')) 'RepairCategoryID'
Add-Table 'dim_repair_shift' 'repair-schedule' @((C 'ShiftID' 'i'),(C 'ShiftName' 's'),(C 'IsOvernightFlag' 'i')) 'ShiftID'
Add-Table 'dim_technician' 'repair-schedule' @((C 'TechnicianID' 'i'),(C 'EmployeeCode' 's'),(C 'FullName' 's'),(C 'HomeLocationID' 'i'),(C 'HireDate' 'dt'),(C 'TerminationDate' 'dt'),(C 'HourlyWageUSD' 'd'),(C 'CertificationLevel' 's')) 'TechnicianID'
Add-Table 'dim_work_order_status' 'repair-schedule' @((C 'StatusID' 'i'),(C 'StatusName' 's'),(C 'Description' 's')) 'StatusID'
Add-Table 'dim_work_type' 'repair-schedule' @((C 'WorkTypeID' 'i'),(C 'WorkTypeName' 's'),(C 'IsPlannedFlag' 'i'),(C 'Description' 's')) 'WorkTypeID'

Add-Table 'fact_po_lines' 'parts-ordered' @(
    (C 'LineID' 'i'),(C 'PurchaseOrderID' 'i'),(C 'PONumber' 's'),(C 'SupplierID' 'i'),(C 'PartID' 'i'),
    (C 'VehicleID' 'i'),(C 'WorkOrderID' 'i'),(C 'WorkOrderNumber' 's'),(C 'LocationID' 'i'),
    (C 'OrderDateID' 'i'),(C 'ReceiptDateID' 'i'),(C 'QuantityOrdered' 'i'),(C 'QuantityReceived' 'i'),
    (C 'UnitCostUSD' 'd'),(C 'LineTotalUSD' 'd'),(C 'ExpediteFeeUSD' 'd'),(C 'LeadTimeDays' 'i'),(C 'IsEmergencyFlag' 'i')
) 'LineID'
Add-Table 'dim_part' 'parts-ordered' @((C 'PartID' 'i'),(C 'PartNumber' 's'),(C 'PartName' 's'),(C 'CategoryID' 'i'),(C 'CompatibleVehicleClass' 's'),(C 'StandardUnitCostUSD' 'd'),(C 'IsStockedFlag' 'i'),(C 'UnitOfMeasure' 's')) 'PartID'
Add-Table 'dim_part_category' 'parts-ordered' @((C 'CategoryID' 'i'),(C 'CategoryName' 's'),(C 'Description' 's')) 'CategoryID'
Add-Table 'dim_po_status' 'parts-ordered' @((C 'StatusID' 'i'),(C 'StatusName' 's'),(C 'Description' 's')) 'StatusID'
Add-Table 'dim_purchase_order' 'parts-ordered' @((C 'PurchaseOrderID' 'i'),(C 'PONumber' 's'),(C 'SupplierID' 'i'),(C 'LocationID' 'i'),(C 'OrderTypeName' 's'),(C 'OrderDateID' 'i'),(C 'ExpectedReceiptDateID' 'i'),(C 'RequestedByTechnicianID' 'i'),(C 'StatusID' 'i'),(C 'TotalOrderValueUSD' 'd')) 'PurchaseOrderID'
Add-Table 'dim_supplier' 'parts-ordered' @((C 'SupplierID' 'i'),(C 'SupplierCode' 's'),(C 'SupplierName' 's'),(C 'City' 's'),(C 'State' 's'),(C 'SupplierSpecialty' 's'),(C 'BaseLeadDays' 'i'),(C 'PaymentTerms' 's'),(C 'IsLocalFlag' 'i')) 'SupplierID'

Add-Table 'fact_trips' 'vehicle-telematics' @(
    (C 'TripID' 'i'),(C 'TripNumber' 's'),(C 'VehicleID' 'i'),(C 'DriverEmployeeID' 'i'),(C 'LocationID' 'i'),
    (C 'TourID' 'i'),(C 'TripPurposeID' 'i'),(C 'PrimaryGeofenceZoneID' 'i'),(C 'TerrainID' 'i'),(C 'WeatherConditionID' 'i'),
    (C 'StartDateID' 'i'),(C 'EndDateID' 'i'),(C 'StartDateTime' 'dt'),(C 'EndDateTime' 'dt'),(C 'DurationMinutes' 'i'),
    (C 'DistanceKm' 'd'),(C 'AvgSpeedKph' 'd'),(C 'MaxSpeedKph' 'd'),(C 'SpeedLimitKph' 'd'),(C 'EngineHours' 'd'),
    (C 'IdleMinutes' 'd'),(C 'FuelUsedLiters' 'd'),(C 'FuelLevelStartPct' 'd'),(C 'FuelLevelEndPct' 'd'),
    (C 'BatteryVoltageStart' 'd'),(C 'BatteryVoltageEnd' 'd'),(C 'AmbientTempC' 'd'),(C 'MaxEngineTempC' 'd'),
    (C 'HarshBrakingCount' 'i'),(C 'RapidAccelerationCount' 'i'),(C 'SharpCorneringCount' 'i'),(C 'OverspeedMinutes' 'd'),
    (C 'GeofenceBreachCount' 'i'),(C 'DTCCount' 'i'),(C 'SafetyScore' 'i'),(C 'GuestCount' 'i'),(C 'TripStatus' 's'),
    (C 'OdometerKmAtStart' 'd'),(C 'OdometerKmAtEnd' 'd')
) 'TripID'
Add-Table 'fact_pings' 'vehicle-telematics' @(
    (C 'PingID' 'i'),(C 'PingDateTime' 'dt'),(C 'DateID' 'i'),(C 'TripID' 'i'),(C 'VehicleID' 'i'),
    (C 'DriverEmployeeID' 'i'),(C 'LocationID' 'i'),(C 'GeofenceZoneID' 'i'),(C 'TerrainID' 'i'),
    (C 'Latitude' 'd'),(C 'Longitude' 'd'),(C 'AltitudeM' 'd'),(C 'SpeedKph' 'd'),(C 'HeadingDegrees' 'i'),
    (C 'EngineRPM' 'i'),(C 'EngineTempC' 'd'),(C 'BatteryVoltage' 'd'),(C 'FuelLevelPct' 'd'),(C 'OdometerKm' 'd'),(C 'IsMovingFlag' 'i')
) 'PingID'
Add-Table 'fact_events' 'vehicle-telematics' @(
    (C 'EventID' 'i'),(C 'TripID' 'i'),(C 'VehicleID' 'i'),(C 'DriverEmployeeID' 'i'),(C 'LocationID' 'i'),
    (C 'GeofenceZoneID' 'i'),(C 'DateID' 'i'),(C 'EventDateTime' 'dt'),(C 'EventTypeID' 'i'),(C 'SeverityName' 's'),
    (C 'SpeedKph' 'd'),(C 'Latitude' 'd'),(C 'Longitude' 'd'),(C 'Description' 's'),
    (C 'RelatedWorkOrderID' 'i'),(C 'RelatedWorkOrderNumber' 's')
) 'EventID'
Add-Table 'fact_daily_vehicle_summary' 'vehicle-telematics' @(
    (C 'DailySummaryID' 'i'),(C 'VehicleID' 'i'),(C 'LocationID' 'i'),(C 'DateID' 'i'),(C 'TripCount' 'i'),
    (C 'GuestTourCount' 'i'),(C 'PrivateRentalCount' 'i'),(C 'StaffTripCount' 'i'),(C 'CompletedTripCount' 'i'),
    (C 'InterruptedTripCount' 'i'),(C 'TotalDistanceKm' 'd'),(C 'EngineHours' 'd'),(C 'IdleMinutes' 'd'),
    (C 'FuelUsedLiters' 'd'),(C 'MaxSpeedKph' 'd'),(C 'HarshBrakingCount' 'i'),(C 'RapidAccelerationCount' 'i'),
    (C 'SharpCorneringCount' 'i'),(C 'OverspeedMinutes' 'd'),(C 'GeofenceBreachCount' 'i'),(C 'DTCCount' 'i'),
    (C 'AvgSafetyScore' 'd'),(C 'StartOdometerKm' 'd'),(C 'EndOdometerKm' 'd'),(C 'UtilizationPct' 'd')
) 'DailySummaryID'
Add-Table 'dim_driver' 'vehicle-telematics' @((C 'DriverEmployeeID' 'i'),(C 'EmployeeCode' 's'),(C 'FullName' 's'),(C 'RoleID' 'i'),(C 'HomeLocationID' 'i'),(C 'HireDate' 'dt'),(C 'TerminationDate' 'dt'),(C 'EmploymentType' 's'),(C 'HourlyWageUSD' 'd'),(C 'SkillTier' 's')) 'DriverEmployeeID'
Add-Table 'dim_event_type' 'vehicle-telematics' @((C 'EventTypeID' 'i'),(C 'EventTypeName' 's'),(C 'Description' 's')) 'EventTypeID'
Add-Table 'dim_geofence_zone' 'vehicle-telematics' @((C 'ZoneID' 'i'),(C 'ZoneName' 's'),(C 'LocationID' 'i'),(C 'ZoneType' 's'),(C 'SpeedLimitKph' 'd'),(C 'TerrainID' 'i'),(C 'Description' 's')) 'ZoneID'
Add-Table 'dim_terrain' 'vehicle-telematics' @((C 'TerrainID' 'i'),(C 'TerrainName' 's'),(C 'Description' 's')) 'TerrainID'
Add-Table 'dim_trip_purpose' 'vehicle-telematics' @((C 'TripPurposeID' 'i'),(C 'TripPurposeName' 's'),(C 'Description' 's')) 'TripPurposeID'
Add-Table 'dim_weather_condition' 'vehicle-telematics' @((C 'WeatherConditionID' 'i'),(C 'WeatherConditionName' 's'),(C 'TempBiasC' 'd'),(C 'Visibility' 's'),(C 'WindImpact' 's')) 'WeatherConditionID'

Add-Table 'fact_shifts' 'employee-scheduling' @(
    (C 'ShiftID' 'i'),(C 'EmployeeID' 'i'),(C 'RoleID' 'i'),(C 'LocationID' 'i'),(C 'HomeLocationID' 'i'),
    (C 'IsBorrowedLocationFlag' 'i'),(C 'ShiftTypeID' 'i'),(C 'StatusID' 'i'),(C 'DateID' 'i'),
    (C 'ScheduledStartTime' 'dt'),(C 'ScheduledEndTime' 'dt'),(C 'ActualStartTime' 'dt'),(C 'ActualEndTime' 'dt'),
    (C 'ScheduledHours' 'd'),(C 'ActualHours' 'd'),(C 'OvertimeHours' 'd'),(C 'IsOvertimeFlag' 'i'),
    (C 'LateMinutes' 'i'),(C 'LaborCostUSD' 'd'),(C 'IsWeekendShift' 'i'),(C 'IsHolidayShift' 'i')
) 'ShiftID'
Add-Table 'fact_daily_labor_summary' 'employee-scheduling' @(
    (C 'DailyLaborID' 'i'),(C 'DateID' 'i'),(C 'LocationID' 'i'),(C 'ScheduledShiftCount' 'i'),(C 'ActualHeadcount' 'i'),
    (C 'ScheduledHours' 'd'),(C 'ActualHours' 'd'),(C 'OvertimeHours' 'd'),(C 'OvertimeShiftCount' 'i'),
    (C 'AbsenceCount' 'i'),(C 'PTOCount' 'i'),(C 'SentHomeCount' 'i'),(C 'TrainingCount' 'i'),
    (C 'CancelledShiftCount' 'i'),(C 'BorrowedShiftCount' 'i'),(C 'LaborCostUSD' 'd'),
    (C 'AvgActualHoursPerWorkedShift' 'd'),(C 'UtilizationPct' 'd')
) 'DailyLaborID'
Add-Table 'dim_employee_shift_pattern' 'employee-scheduling' @(
    (C 'PatternID' 'i'),(C 'EmployeeID' 'i'),(C 'MondayFlag' 'i'),(C 'TuesdayFlag' 'i'),(C 'WednesdayFlag' 'i'),
    (C 'ThursdayFlag' 'i'),(C 'FridayFlag' 'i'),(C 'SaturdayFlag' 'i'),(C 'SundayFlag' 'i'),
    (C 'UsualShiftTypeID' 'i'),(C 'TargetHoursPerWeek' 'i'),(C 'PatternNote' 's')
) 'PatternID'
Add-Table 'dim_shift_status' 'employee-scheduling' @((C 'StatusID' 'i'),(C 'StatusName' 's'),(C 'IsWorkedFlag' 'i'),(C 'Description' 's')) 'StatusID'
Add-Table 'dim_shift_type' 'employee-scheduling' @((C 'ShiftTypeID' 'i'),(C 'ShiftName' 's'),(C 'StartTime' 's'),(C 'EndTime' 's'),(C 'IsOvernightFlag' 'i')) 'ShiftTypeID'

# Shared dimensions (single definitions, Employee Tips files where identical).
Add-Table 'dim_date' 'employee-tips' @(
    (C 'DateID' 'i'),(C 'Date' 'dt'),(C 'Year' 'i'),(C 'Quarter' 'i'),(C 'Month' 'i'),
    (C 'MonthName' 's'),(C 'YearMonth' 's'),(C 'WeekdayName' 's'),(C 'DayOfWeek' 'i'),
    (C 'IsWeekend' 'i'),(C 'Season' 's'),(C 'HolidayName' 's'),(C 'IsOperatingDay' 'i')
) 'DateID'
Add-Table 'dim_employee' 'employee-tips' @(
    (C 'EmployeeID' 'i'),(C 'EmployeeCode' 's'),(C 'FullName' 's'),(C 'Gender' 's'),(C 'RoleID' 'i'),
    (C 'HomeLocationID' 'i'),(C 'HireDate' 'dt'),(C 'TerminationDate' 'dt'),(C 'EmploymentType' 's'),
    (C 'TipEligibleFlag' 'i'),(C 'HourlyWageUSD' 'd')
) 'EmployeeID'
Add-Table 'dim_location' 'employee-tips' @(
    (C 'LocationID' 'i'),(C 'LocationCode' 's'),(C 'LocationName' 's'),(C 'City' 's'),(C 'State' 's'),
    (C 'LocationType' 's'),(C 'OperatingSeason' 's')
) 'LocationID'
Add-Table 'dim_role' 'employee-tips' @(
    (C 'RoleID' 'i'),(C 'RoleCode' 's'),(C 'RoleName' 's'),(C 'RoleCategory' 's'),(C 'TipEligibleFlag' 'i'),(C 'Notes' 's')
) 'RoleID'
Add-Table 'dim_tour' 'employee-tips' @(
    (C 'TourID' 'i'),(C 'TourCode' 's'),(C 'TourName' 's'),(C 'TourCategory' 's'),(C 'DurationMinutes' 'i'),
    (C 'BasePriceUSD' 'd'),(C 'DefaultVehicleClass' 's'),(C 'AvailableLocations' 's')
) 'TourID'
Add-Table 'dim_vehicle' 'employee-tips' @(
    (C 'VehicleID' 'i'),(C 'VehicleCode' 's'),(C 'VehicleClass' 's'),(C 'CapacitySeats' 'i'),(C 'LocationID' 'i'),
    (C 'ModelYear' 'i'),(C 'Nickname' 's'),(C 'OperationalStatus' 's')
) 'VehicleID'

# Repair Schedule's shift dimension is named dim_shift in its CSV; model renames
# only the TMDL table to dim_repair_shift via the file mapping below.
$FileByTable = @{
    'dim_repair_shift' = 'dim_shift'
}

# ---------------------------------------------------------------------------
# Measures (name -> table, expr, format)
# ---------------------------------------------------------------------------
$Measures = @(
    # Tips
    @{Table='fact_tips'; Name='Total Tips USD'; Expr='SUM(fact_tips[TipAmountUSD])'; Fmt='#,##0'},
    @{Table='fact_tips'; Name='Total Ticket Revenue USD'; Expr='SUM(fact_tips[TicketRevenueUSD])'; Fmt='#,##0'},
    @{Table='fact_tips'; Name='Avg Tip USD'; Expr='AVERAGE(fact_tips[TipAmountUSD])'; Fmt='#,##0.00'},
    @{Table='fact_tips'; Name='Tips per Booking'; Expr='DIVIDE([Total Tips USD], COUNTROWS(fact_tips))'; Fmt='0.00'},
    @{Table='fact_tips'; Name='Avg Tip % of Ticket'; Expr='DIVIDE([Total Tips USD], [Total Ticket Revenue USD])'; Fmt='0.0%'},
    @{Table='fact_tips'; Name='Direct Tips USD'; Expr='CALCULATE([Total Tips USD], fact_tips[IsPooledTip] = 0)'; Fmt='#,##0'},
    @{Table='fact_tips'; Name='Pooled Tips USD'; Expr='CALCULATE([Total Tips USD], fact_tips[IsPooledTip] = 1)'; Fmt='#,##0'},
    @{Table='fact_tips'; Name='Tip Count'; Expr='COUNTROWS(fact_tips)'; Fmt='#,##0'},
    # Repairs
    @{Table='fact_work_orders'; Name='Work Orders'; Expr='COUNTROWS(fact_work_orders)'; Fmt='#,##0'},
    @{Table='fact_work_orders'; Name='Completed Work Orders'; Expr='CALCULATE(COUNTROWS(fact_work_orders), fact_work_orders[StatusID] = 1)'; Fmt='#,##0'},
    @{Table='fact_work_orders'; Name='Total Repair Cost USD'; Expr='SUM(fact_work_orders[TotalCostUSD])'; Fmt='#,##0'},
    @{Table='fact_work_orders'; Name='Total Labor Cost USD'; Expr='SUM(fact_work_orders[LaborCostUSD])'; Fmt='#,##0'},
    @{Table='fact_work_orders'; Name='Total Parts Cost USD'; Expr='SUM(fact_work_orders[PartsCostUSD])'; Fmt='#,##0'},
    @{Table='fact_work_orders'; Name='Total Downtime Hours'; Expr='SUM(fact_work_orders[DowntimeHours])'; Fmt='#,##0'},
    @{Table='fact_work_orders'; Name='Avg Labor Hours'; Expr='AVERAGE(fact_work_orders[ActualLaborHours])'; Fmt='0.0'},
    @{Table='fact_work_orders'; Name='MTTR Hours'; Expr='DIVIDE([Total Downtime Hours], [Completed Work Orders])'; Fmt='0.0'},
    @{Table='fact_work_orders'; Name='Corrective Share'; Expr='DIVIDE(CALCULATE(COUNTROWS(fact_work_orders), fact_work_orders[WorkTypeID] = 1), COUNTROWS(fact_work_orders))'; Fmt='0.0%'},
    @{Table='fact_work_orders'; Name='Parts Pending Backlog'; Expr='CALCULATE(COUNTROWS(fact_work_orders), fact_work_orders[StatusID] = 5)'; Fmt='#,##0'},
    @{Table='fact_work_orders'; Name='Warranty Recovery USD'; Expr='CALCULATE([Total Repair Cost USD], fact_work_orders[WarrantyClaimFlag] = 1)'; Fmt='#,##0'},
    # Parts
    @{Table='fact_po_lines'; Name='PO Lines'; Expr='COUNTROWS(fact_po_lines)'; Fmt='#,##0'},
    @{Table='fact_po_lines'; Name='Purchase Orders'; Expr='COUNTROWS(dim_purchase_order)'; Fmt='#,##0'},
    @{Table='fact_po_lines'; Name='Total Ordered Value USD'; Expr='SUM(fact_po_lines[LineTotalUSD]) + SUM(fact_po_lines[ExpediteFeeUSD])'; Fmt='#,##0'},
    @{Table='fact_po_lines'; Name='Units Ordered'; Expr='SUM(fact_po_lines[QuantityOrdered])'; Fmt='#,##0'},
    @{Table='fact_po_lines'; Name='Units Received'; Expr='SUM(fact_po_lines[QuantityReceived])'; Fmt='#,##0'},
    @{Table='fact_po_lines'; Name='Fill Rate'; Expr='DIVIDE([Units Received], [Units Ordered])'; Fmt='0.0%'},
    @{Table='fact_po_lines'; Name='Avg Lead Time Days'; Expr='AVERAGE(fact_po_lines[LeadTimeDays])'; Fmt='0.0'},
    @{Table='fact_po_lines'; Name='Emergency Spend Share'; Expr='DIVIDE(CALCULATE([Total Ordered Value USD], fact_po_lines[IsEmergencyFlag] = 1), [Total Ordered Value USD])'; Fmt='0.0%'},
    @{Table='fact_po_lines'; Name='Open POs'; Expr='CALCULATE(COUNTROWS(dim_purchase_order), dim_po_status[StatusID] = 1)'; Fmt='#,##0'},
    @{Table='fact_po_lines'; Name='Allocated PO Lines'; Expr='CALCULATE(COUNTROWS(fact_po_lines), NOT ISBLANK(fact_po_lines[WorkOrderID]))'; Fmt='#,##0'},
    @{Table='fact_po_lines'; Name='Avg Unit Cost USD'; Expr='DIVIDE([Total Ordered Value USD], [Units Ordered])'; Fmt='#,##0.00'},
    # Telematics
    @{Table='fact_trips'; Name='Trips'; Expr='COUNTROWS(fact_trips)'; Fmt='#,##0'},
    @{Table='fact_trips'; Name='Guest Trips'; Expr='CALCULATE(COUNTROWS(fact_trips), fact_trips[TripPurposeID] = 1)'; Fmt='#,##0'},
    @{Table='fact_trips'; Name='Total Distance Km'; Expr='SUM(fact_trips[DistanceKm])'; Fmt='#,##0'},
    @{Table='fact_trips'; Name='Avg Safety Score'; Expr='AVERAGE(fact_trips[SafetyScore])'; Fmt='0.0'},
    @{Table='fact_trips'; Name='Harsh Events'; Expr='SUM(fact_trips[HarshBrakingCount]) + SUM(fact_trips[RapidAccelerationCount]) + SUM(fact_trips[SharpCorneringCount])'; Fmt='#,##0'},
    @{Table='fact_trips'; Name='Harsh Events per 100 km'; Expr='DIVIDE([Harsh Events], [Total Distance Km]) * 100'; Fmt='0.00'},
    @{Table='fact_trips'; Name='Fuel per Trip L'; Expr='DIVIDE(SUM(fact_trips[FuelUsedLiters]), [Trips])'; Fmt='0.0'},
    @{Table='fact_trips'; Name='DTCs Raised'; Expr='SUM(fact_trips[DTCCount])'; Fmt='#,##0'},
    @{Table='fact_daily_vehicle_summary'; Name='Avg Utilization %'; Expr='AVERAGE(fact_daily_vehicle_summary[UtilizationPct])'; Fmt='0.0'},
    @{Table='fact_daily_vehicle_summary'; Name='Vehicle Days'; Expr='COUNTROWS(fact_daily_vehicle_summary)'; Fmt='#,##0'},
    @{Table='fact_events'; Name='Safety Events'; Expr='COUNTROWS(fact_events)'; Fmt='#,##0'},
    @{Table='fact_pings'; Name='Telematics Pings'; Expr='COUNTROWS(fact_pings)'; Fmt='#,##0'},
    # Scheduling
    @{Table='fact_shifts'; Name='Scheduled Hours'; Expr='SUM(fact_shifts[ScheduledHours])'; Fmt='#,##0'},
    @{Table='fact_shifts'; Name='Actual Hours'; Expr='SUM(fact_shifts[ActualHours])'; Fmt='#,##0'},
    @{Table='fact_shifts'; Name='Overtime Hours'; Expr='SUM(fact_shifts[OvertimeHours])'; Fmt='#,##0'},
    @{Table='fact_shifts'; Name='Overtime Share %'; Expr='DIVIDE([Overtime Hours], [Actual Hours])'; Fmt='0.0%'},
    @{Table='fact_shifts'; Name='Labor Cost USD'; Expr='SUM(fact_shifts[LaborCostUSD])'; Fmt='#,##0'},
    @{Table='fact_shifts'; Name='Blended Wage USD/hr'; Expr='DIVIDE([Labor Cost USD], [Actual Hours])'; Fmt='#,##0.00'},
    @{Table='fact_shifts'; Name='Shifts Worked'; Expr='CALCULATE(COUNTROWS(fact_shifts), fact_shifts[ActualHours] > 0)'; Fmt='#,##0'},
    @{Table='fact_shifts'; Name='Schedule Utilisation %'; Expr='DIVIDE([Actual Hours], [Scheduled Hours])'; Fmt='0.0%'},
    @{Table='fact_shifts'; Name='Absence Rate %'; Expr='DIVIDE(CALCULATE(COUNTROWS(fact_shifts), fact_shifts[StatusID] = 4) + CALCULATE(COUNTROWS(fact_shifts), fact_shifts[StatusID] = 5), COUNTROWS(fact_shifts))'; Fmt='0.0%'},
    @{Table='fact_shifts'; Name='Avg Hours per Worked Shift'; Expr='DIVIDE([Actual Hours], [Shifts Worked])'; Fmt='0.0'},
    @{Table='fact_daily_labor_summary'; Name='Location Days'; Expr='COUNTROWS(fact_daily_labor_summary)'; Fmt='#,##0'},
    @{Table='fact_daily_labor_summary'; Name='Avg Daily Utilisation %'; Expr='AVERAGE(fact_daily_labor_summary[UtilizationPct])'; Fmt='0.0'}
)

# ---------------------------------------------------------------------------
# Relationships: FromTable.FromCol -> ToTable.ToCol (single direction)
#
# STRICT STAR SCHEMA (learned from Desktop ambiguity errors):
# Desktop rejects the model if ANY dimension pair has two active filter paths,
# e.g. fact_tips->dim_location AND fact_tips->dim_vehicle->dim_location.
# Therefore: facts link DIRECTLY to dimensions only. Dimension->dimension
# ("snowflake") links are omitted even where columns exist â€” attributes remain
# available as plain columns on their own dimension tables.
#
# Exceptions kept (no alternate path exists):
#  - fact_po_lines -> dim_purchase_order -> dim_supplier / dim_po_status /
#    dim_technician (header attributes; fact does NOT also link supplier/tech
#    directly... but fact DOES link SupplierID, so header->supplier is REMOVED
#    below in favour of the fact link; header->status/tech retained as unique)
#  - dim_part -> dim_part_category (fact has no CategoryID link)
#  - dim_employee_shift_pattern -> dim_shift_type (pattern-only fact path)
#  - fact_trips -> dim_driver (new: driver skill tier; replaces the ambiguous
#    fact_trips->dim_employee path for the Safety page's SkillTier visual.
#    NOTE: a DriverEmployeeID column can only have ONE active relationship, so
#    fact_trips routes to dim_driver while fact_pings/fact_events/fact_shifts
#    keep routing to dim_employee. Employee-name visuals on Safety page have
#    been repointed accordingly in the visual builders.)
# ---------------------------------------------------------------------------
$Relationships = @(
    # Employee Tips
    @('fact_tips','DateID','dim_date','DateID'),
    @('fact_tips','LocationID','dim_location','LocationID'),
    @('fact_tips','TourID','dim_tour','TourID'),
    @('fact_tips','VehicleID','dim_vehicle','VehicleID'),
    @('fact_tips','EmployeeID','dim_employee','EmployeeID'),
    @('fact_tips','RoleID','dim_role','RoleID'),
    @('fact_tips','PaymentMethodID','dim_payment_method','PaymentMethodID'),
    @('fact_tips','TipSourceID','dim_tip_source','TipSourceID'),

    # Repair Schedule (fact -> dims only; no dim->dim snowflake links)
    @('fact_work_orders','VehicleID','dim_vehicle','VehicleID'),
    @('fact_work_orders','LocationID','dim_location','LocationID'),
    @('fact_work_orders','TechnicianID','dim_technician','TechnicianID'),
    @('fact_work_orders','WorkTypeID','dim_work_type','WorkTypeID'),
    @('fact_work_orders','PriorityID','dim_priority','PriorityID'),
    @('fact_work_orders','RepairCategoryID','dim_repair_category','RepairCategoryID'),
    @('fact_work_orders','FailureCodeID','dim_failure_code','FailureCodeID'),
    @('fact_work_orders','StatusID','dim_work_order_status','StatusID'),
    @('fact_work_orders','ShiftID','dim_repair_shift','ShiftID'),
    @('fact_work_orders','StartDateID','dim_date','DateID'),

    # Parts Ordered (fact dims + unique header links)
    @('fact_po_lines','PurchaseOrderID','dim_purchase_order','PurchaseOrderID'),
    @('fact_po_lines','SupplierID','dim_supplier','SupplierID'),
    @('fact_po_lines','PartID','dim_part','PartID'),
    @('fact_po_lines','VehicleID','dim_vehicle','VehicleID'),
    @('fact_po_lines','LocationID','dim_location','LocationID'),
    @('fact_po_lines','OrderDateID','dim_date','DateID'),
    @('dim_purchase_order','StatusID','dim_po_status','StatusID'),
    @('dim_purchase_order','RequestedByTechnicianID','dim_technician','TechnicianID'),
    # NOTE: dim_purchase_order.OrderDateID -> dim_date deliberately omitted:
    # fact_po_lines already links OrderDateID->dim_date, so the header path
    # would create a second fact_po_lines..dim_date path (ambiguous).
    @('dim_part','CategoryID','dim_part_category','CategoryID'),

    # Vehicle Telematics (trips -> dim_driver for SkillTier; pings/events -> dim_employee)
    @('fact_trips','VehicleID','dim_vehicle','VehicleID'),
    @('fact_trips','DriverEmployeeID','dim_driver','DriverEmployeeID'),
    @('fact_trips','LocationID','dim_location','LocationID'),
    @('fact_trips','TourID','dim_tour','TourID'),
    @('fact_trips','TripPurposeID','dim_trip_purpose','TripPurposeID'),
    @('fact_trips','PrimaryGeofenceZoneID','dim_geofence_zone','ZoneID'),
    @('fact_trips','TerrainID','dim_terrain','TerrainID'),
    @('fact_trips','WeatherConditionID','dim_weather_condition','WeatherConditionID'),
    @('fact_trips','StartDateID','dim_date','DateID'),
    @('fact_pings','VehicleID','dim_vehicle','VehicleID'),
    @('fact_pings','DriverEmployeeID','dim_employee','EmployeeID'),
    @('fact_pings','LocationID','dim_location','LocationID'),
    @('fact_pings','GeofenceZoneID','dim_geofence_zone','ZoneID'),
    @('fact_pings','TerrainID','dim_terrain','TerrainID'),
    @('fact_pings','DateID','dim_date','DateID'),
    @('fact_events','VehicleID','dim_vehicle','VehicleID'),
    @('fact_events','DriverEmployeeID','dim_employee','EmployeeID'),
    @('fact_events','LocationID','dim_location','LocationID'),
    @('fact_events','GeofenceZoneID','dim_geofence_zone','ZoneID'),
    @('fact_events','EventTypeID','dim_event_type','EventTypeID'),
    @('fact_events','DateID','dim_date','DateID'),
    @('fact_daily_vehicle_summary','VehicleID','dim_vehicle','VehicleID'),
    @('fact_daily_vehicle_summary','LocationID','dim_location','LocationID'),
    @('fact_daily_vehicle_summary','DateID','dim_date','DateID'),

    # Employee Scheduling
    @('fact_shifts','EmployeeID','dim_employee','EmployeeID'),
    @('fact_shifts','RoleID','dim_role','RoleID'),
    @('fact_shifts','LocationID','dim_location','LocationID'),
    # NOTE: fact_shifts.HomeLocationID -> dim_location deliberately omitted:
    # two active links from one fact to the same dimension = ambiguous paths
    # ('fact_shifts'->'dim_location' twice). HomeLocationID stays a plain
    # column (borrowed-cover analysis uses IsBorrowedLocationFlag instead).
    @('fact_shifts','ShiftTypeID','dim_shift_type','ShiftTypeID'),
    @('fact_shifts','StatusID','dim_shift_status','StatusID'),
    @('fact_shifts','DateID','dim_date','DateID'),
    @('fact_daily_labor_summary','LocationID','dim_location','LocationID'),
    @('fact_daily_labor_summary','DateID','dim_date','DateID'),
    @('dim_employee_shift_pattern','UsualShiftTypeID','dim_shift_type','ShiftTypeID')
)

function MType($kind) {
    switch ($kind) { 'i' {'Int64.Type'} 'd' {'type number'} 's' {'type text'} 'dt' {'type datetime'} default {'type text'} }
}
function TmdlType($kind) {
    switch ($kind) { 'i' {'int64'} 'd' {'double'} 's' {'string'} 'dt' {'dateTime'} default {'string'} }
}
function SummarizeBy($tableName, $col) {
    $n = $col.Name
    if ($n -match '^(Is|Total|Avg)') { return 'sum' }
    if ($col.Kind -eq 'd') { return 'sum' }
    if ($col.Kind -eq 'i') {
        if ($n -like '*ID' -or $n -like 'Year' -or $n -like 'Month*' -or $n -like 'Quarter*') { return 'count' }
        return 'sum'
    }
    return 'none'
}

# ---------------------------------------------------------------------------
# Clean + scaffold model
# ---------------------------------------------------------------------------
foreach ($p in @($ModelDir, (Join-Path $Root 'employee-tips.Report'), (Join-Path $Root 'repair-schedule.Report'), (Join-Path $Root 'parts-ordered.Report'), (Join-Path $Root 'vehicle-telematics.Report'), (Join-Path $Root 'employee-scheduling.Report'), (Join-Path $Root 'overview.Report'))) {
    if (Test-Path $p) { Remove-Item $p -Recurse -Force }
}
New-Item -ItemType Directory -Force -Path $TablesDir, (Join-Path $DefDir 'cultures'), (Join-Path $ModelDir '.pbi') | Out-Null

# Desktop 2.161 .pbip entry schema (from template.pbip): artifacts[].report.path only.
Write-Utf8 (Join-Path $Root 'sunbuggy.pbip') (@{
    version = '1.0'
    artifacts = @(
        @{ report=@{ path='employee-tips.Report' } },
        @{ report=@{ path='repair-schedule.Report' } },
        @{ report=@{ path='parts-ordered.Report' } },
        @{ report=@{ path='vehicle-telematics.Report' } },
        @{ report=@{ path='employee-scheduling.Report' } },
        @{ report=@{ path='overview.Report' } }
    )
    settings = @{ enableAutoRecovery = $true }
} | ConvertTo-Json -Depth 8)

# Desktop 2.161 semantic-model entry shape (from template.SemanticModel\definition.pbism).
# version 4.2 selects the TMDL definition folder; older shapes make Desktop expect model.bim.
Write-Utf8 (Join-Path $ModelDir 'definition.pbism') (@{ version='4.2'; settings=@{} } | ConvertTo-Json -Depth 4)
Write-Utf8 (Join-Path $ModelDir '.platform') (@{
    '$schema' = 'https://developer.microsoft.com/json-schemas/fabric/gitIntegration/platformProperties/2.0.0/schema.json'
    metadata = @{ type='SemanticModel'; displayName='sunbuggy' }
    config = @{ version='2.0'; logicalId=(New-GuidStr) }
} | ConvertTo-Json -Depth 6)
Write-Utf8 (Join-Path $ModelDir '.pbi\editorSettings.json') (@{
    version='1.0'; autodetectRelationships=$true; parallelQueryLoading=$true
    typeDetectionEnabled=$true; relationshipImportEnabled=$true; runBackgroundAnalysis=$true
    shouldNotifyUserOfNameConflictResolution=$true
} | ConvertTo-Json -Depth 4)
Write-Utf8 (Join-Path $ModelDir '.pbi\localSettings.json') (@{
    version='1.2'; userConsent=@{}
} | ConvertTo-Json -Depth 4)

$tableOrder = @($Tables.Keys)
$queryOrderList = ($tableOrder | ForEach-Object { '"' + $_ + '"' }) -join ', '
$modelLines = @(
    'model Model',
    "$(T 1)culture: en-US",
    "$(T 1)defaultPowerBIDataSourceVersion: powerBI_V3",
    "$(T 1)sourceQueryCulture: en-US",
    "$(T 1)valueFilterBehavior: independent",
    "$(T 1)dataAccessOptions",
    "$(T 2)legacyRedirects",
    "$(T 2)returnErrorValuesAsNull",
    '',
    'annotation __PBI_TimeIntelligenceEnabled = 1',
    '',
    "annotation PBI_QueryOrder = [$queryOrderList]",
    '',
    "annotation PBI_ProTooling = [`"DevMode`"]",
    ''
)
# CRITICAL: template.tmdl puts annotation/ref lines at column 0 (tab-indented
# children are invalid here: "Unexpected line type: ReferenceObject!" line 16).
foreach ($t in $tableOrder) { $modelLines += "ref table $t" }
$modelLines += ''
$modelLines += 'ref cultureInfo en-US'
Write-Utf8 (Join-Path $DefDir 'model.tmdl') ($modelLines -join "`n")
Write-Utf8 (Join-Path $DefDir 'database.tmdl') "database`n$(T 1)compatibilityLevel: 1606`n"
Write-Utf8 (Join-Path $DefDir 'cultures\en-US.tmdl') "cultureInfo en-US`n"

$diagramNodes = @()
$i = 0
foreach ($t in $tableOrder) {
    $col = $i % 5; $row = [math]::Floor($i / 5)
    $diagramNodes += @{
        location = @{ x = 20 + ($col * 270); y = 20 + ($row * 340) }
        nodeIndex = $t
        nodeLineageTag = $Tables[$t].LineageTag
        size = @{ height = 300; width = 234 }
        zIndex = $i
    }
    $i++
}
Write-Utf8 (Join-Path $ModelDir 'diagramLayout.json') (@{
    version='1.1.0'
    diagrams = @(@{
        ordinal=0; scrollPosition=@{x=0;y=0}; nodes=$diagramNodes; name='All tables'
        zoomValue=100; pinKeyFieldsToTop=$false; showExtraHeaderInfo=$false
        hideKeyFieldsWhenCollapsed=$false; tablesLocked=$false
    })
    selectedDiagram='All tables'; defaultDiagram='All tables'
} | ConvertTo-Json -Depth 8)

# ---------------------------------------------------------------------------
# Tables (TMDL, template dialect: tabs, lineageTag, single-file Csv.Document)
# ---------------------------------------------------------------------------
foreach ($tableName in $tableOrder) {
    $spec = $Tables[$tableName]
    $spec.LineageTag = New-GuidStr
    $fileBase = if ($FileByTable.ContainsKey($tableName)) { $FileByTable[$tableName] } else { $tableName }
    $csvPath = Join-Path $Root "$($spec.Topic)\data\csv\$fileBase.csv"
    if (-not (Test-Path $csvPath)) { throw "Missing CSV for $tableName`: $csvPath" }

    $sb = [System.Text.StringBuilder]::new()
    [void]$sb.AppendLine("table $tableName")
    [void]$sb.AppendLine("`tlineageTag: $($spec.LineageTag)")
    [void]$sb.AppendLine('')
    foreach ($c in $spec.Columns) {
        [void]$sb.AppendLine("`tcolumn $($c.Name)")
        [void]$sb.AppendLine("`t`tdataType: $(TmdlType $c.Kind)")
        if ($c.Kind -eq 'i') { [void]$sb.AppendLine("`t`tformatString: 0") }
        if ($c.Kind -eq 'dt') { [void]$sb.AppendLine("`t`tformatString: General Date") }
        [void]$sb.AppendLine("`t`tlineageTag: $(New-GuidStr)")
        [void]$sb.AppendLine("`t`t" + "summarizeBy: $(SummarizeBy $tableName $c)")
        [void]$sb.AppendLine("`t`tsourceColumn: $($c.Name)")
        if ($c.Name -eq $spec.Pk) { [void]$sb.AppendLine("`t`tisKey") }
        [void]$sb.AppendLine('')
        [void]$sb.AppendLine("`t`tannotation SummarizationSetBy = Automatic")
        if ($c.Kind -eq 'd') { [void]$sb.AppendLine("`t`tannotation PBI_FormatHint = {`"isGeneralNumber`":true}") }
        [void]$sb.AppendLine('')
    }
    foreach ($m in ($Measures | Where-Object { $_.Table -eq $tableName })) {
        # Minimal Desktop dialect: lineageTag + formatString ONLY. Desktop 2.161
        # rejects description (/summarizeBy/isHidden unverified) with
        # "UnknownKeyword â€” description is not a supported property" (line 169).
        # Omit unsupported measure properties entirely; do not rename-and-retry.
        [void]$sb.AppendLine("`tmeasure '$($m.Name)' = $($m.Expr)")
        [void]$sb.AppendLine("`t`tlineageTag: $(New-GuidStr)")
        [void]$sb.AppendLine("`t`tformatString: $($m.Fmt)")
        [void]$sb.AppendLine('')
    }
    $colTypes = ($spec.Columns | ForEach-Object { "{`"$($_.Name)`", $(MType $_.Kind)}" }) -join ', '
    $colsCount = $spec.Columns.Count
    [void]$sb.AppendLine("`tpartition $tableName = m")
    [void]$sb.AppendLine("`t`tmode: import")
    [void]$sb.AppendLine("`t`tsource =")
    [void]$sb.AppendLine("`t`t`t`tlet")
    [void]$sb.AppendLine("`t`t`t`t    Source = Csv.Document(File.Contents(`"$csvPath`"),[Delimiter=`",`", Columns=$colsCount, Encoding=65001, QuoteStyle=QuoteStyle.None]),")
    [void]$sb.AppendLine("`t`t`t`t    #`"Promoted Headers`" = Table.PromoteHeaders(Source, [PromoteAllScalars=true]),")
    [void]$sb.AppendLine("`t`t`t`t    #`"Changed Type`" = Table.TransformColumnTypes(#`"Promoted Headers`",{$colTypes})")
    [void]$sb.AppendLine("`t`t`t`t`tin")
    [void]$sb.AppendLine("`t`t`t`t    #`"Changed Type`"")
    [void]$sb.AppendLine('')
    [void]$sb.AppendLine("`tannotation PBI_ResultType = Table")
    Write-Utf8 (Join-Path $TablesDir "$tableName.tmdl") $sb.ToString()
    Write-Host "  model table $tableName â† $csvPath"
}

# Relationships â€” Desktop 2.161 TMDL rejects BOTH crossFilterBehavior and
# crossFilterDirection here ("not a supported property in the current context").
# Its own template serializes relationships with only from/to columns
# (single-direction is the default), so emit exactly that.
$relText = foreach ($r in $Relationships) {
    "relationship $(New-GuidStr)`n$(T 1)fromColumn: $($r[0]).$($r[1])`n$(T 1)toColumn: $($r[2]).$($r[3])`n"
}
Write-Utf8 (Join-Path $DefDir 'relationships.tmdl') ($relText -join "`n")

Write-Host ''
Write-Host 'Model generated. Generating reports...'

# ---------------------------------------------------------------------------
# PBIR report generation (template dialect: visualContainer 2.16.0 forms)
# Validated palette: orange #f47230, aqua #00b894, blue #257de0 (light surface).
# Yellow retained only as a labelled highlight accent.
# ---------------------------------------------------------------------------
$SeriesColors = @('#f47230', '#00b894', '#257de0')
$BrandDir = Join-Path $Root 'assets\brand'
$BrandThemeJson = Get-Content (Join-Path $BrandDir 'SunBuggyDusk.json') -Raw

function New-VisualId { -join ((48..57 + 97..102) | Get-Random -Count 16 | ForEach-Object { [char]$_ }) }
function Field-Col($table, $col) {
    # PBIR column node = { Expression: { SourceRef: { Entity } }, Property }.
    # The Expression wrapper is REQUIRED (template's own visual.json shows it;
    # both raw Column and Aggregation.Expression.Column use this shape).
    # Omitting it => every axis/slicer/matrix reference is malformed and
    # Desktop rejects the whole report: "Failed to load the report".
    @{ Expression = @{ SourceRef = @{ Entity = $table } }; Property = $col }
}
function Field-Measure($table, $name) {
    # Returns the INNER measure node only. Proj-Measure wraps it exactly once:
    #   field = { Measure: { Expression: {SourceRef}, Property } }
    # Wrapping twice produced Measure.Measure.Expression... and Desktop
    # rendered a blank report ("Failed to load the report" / NRE dialog).
    @{ Expression = @{ SourceRef = @{ Entity = $table } }; Property = $name }
}
function Proj-Col($table, $col, $aggFn = $null) {
    if ($null -ne $aggFn) {
        $fnMap = @{ Sum=0; Avg=1; Min=2; Max=3; CountA=5 }
        $fn = $fnMap[$aggFn]
        @{ field = @{ Aggregation = @{ Expression = @{ Column = (Field-Col $table $col) }; Function = $fn } }
          queryRef = "$aggFn($table.$col)"; nativeQueryRef = "$aggFn of $col" }
    } else {
        @{ field = @{ Column = (Field-Col $table $col) }
          queryRef = "$table.$col"; nativeQueryRef = $col }
    }
}
function Proj-Measure($table, $name) {
    @{ field = @{ Measure = (Field-Measure $table $name) }
      queryRef = "$table.$name"; nativeQueryRef = $name }
}
# BRANDED VISUALS: brand header band (0..100) is painted into the page
# background PNG, so every visual coordinate is mapped into the content
# area below it (118..1042) with a slight vertical compression.
$script:LayoutTop = 118; $script:LayoutBottom = 1032; $script:LayoutOldTop = 40; $script:LayoutOldBottom = 1030
$script:TopicAccent = $null      # set per report; null = theme default colour
function Map-Pos($pos) {
    $sy = ($script:LayoutBottom - $script:LayoutTop) / ($script:LayoutOldBottom - $script:LayoutOldTop)
    @{ X=$pos.X; Y=[math]::Round($script:LayoutTop + ($pos.Y - $script:LayoutOldTop) * $sy, 1); W=$pos.W; H=[math]::Round($pos.H * $sy, 1); Z=$pos.Z }
}
function Accent-Objects([string]$hex) {
    if (-not $hex) { return $null }
    @{
        dataPoint = @(
            @{
                properties = @{ fill = @{ solid = @{ color = @{ expr = @{ Literal = @{ Value = "'$hex'" } } } } } }
                selector = @{ data = @( @{ dataViewWildcard = @{ matchingOption = 0 } } ) }
            }
        )
    }
}
function New-Visual($type, $queryState, $pos, $objects = $null) {
    $vid = New-VisualId
    $np = Map-Pos $pos
    $vis = @{
        visualType = $type
        query = @{ queryState = $queryState }
        drillFilterOtherVisuals = $true
    }
    if ($objects) { $vis.objects = $objects }
    $v = @{
        '$schema' = 'https://developer.microsoft.com/json-schemas/fabric/item/report/definition/visualContainer/2.16.0/schema.json'
        name = $vid
        position = @{ x=$np.X; y=$np.Y; z=$np.Z; height=$np.H; width=$np.W; tabOrder=$np.Z }
        visual = $vis
    }
    @{ Id=$vid; Json=$v }
}
function CardVisual($x,$y,$w,$h,$z,$table,$col,$title) {
    $qs = @{ Data = @{ projections = @((Proj-Col $table $col 'Sum')) } }
    New-Visual 'cardVisual' $qs @{X=$x;Y=$y;W=$w;H=$h;Z=$z}
}
function MeasureCardVisual($x,$y,$w,$h,$z,$table,$measure,$title) {
    $qs = @{ Data = @{ projections = @((Proj-Measure $table $measure)) } }
    New-Visual 'cardVisual' $qs @{X=$x;Y=$y;W=$w;H=$h;Z=$z}
}
function BarVisual($x,$y,$w,$h,$z,$table,$axisCol,$measureTable,$measure,$title,$horizontal=$true,$color=$null) {
    $qs = @{ Category=@{ projections=@((Proj-Col $table $axisCol)) }; Y=@{ projections=@((Proj-Measure $measureTable $measure)) } }
    $type = if ($horizontal) { 'clusteredBarChart' } else { 'clusteredColumnChart' }
    $c = if ($color) { $color } else { $script:TopicAccent }
    New-Visual $type $qs @{X=$x;Y=$y;W=$w;H=$h;Z=$z} (Accent-Objects $c)
}
function LineVisual($x,$y,$w,$h,$z,$table,$axisCol,$measureTable,$measure,$title,$color=$null) {
    $qs = @{ Category=@{ projections=@((Proj-Col $table $axisCol)) }; Y=@{ projections=@((Proj-Measure $measureTable $measure)) } }
    $c = if ($color) { $color } else { $script:TopicAccent }
    New-Visual 'lineChart' $qs @{X=$x;Y=$y;W=$w;H=$h;Z=$z} (Accent-Objects $c)
}
function AreaVisual($x,$y,$w,$h,$z,$table,$axisCol,$measureTable,$measure,$title,$color=$null) {
    $qs = @{ Category=@{ projections=@((Proj-Col $table $axisCol)) }; Y=@{ projections=@((Proj-Measure $measureTable $measure)) } }
    $c = if ($color) { $color } else { $script:TopicAccent }
    New-Visual 'areaChart' $qs @{X=$x;Y=$y;W=$w;H=$h;Z=$z} (Accent-Objects $c)
}
function DonutVisual($x,$y,$w,$h,$z,$table,$axisCol,$measureTable,$measure,$title) {
    # multi-slice donut: colours come from the theme dataColors palette (brand ramp)
    $qs = @{ Category=@{ projections=@((Proj-Col $table $axisCol)) }; Y=@{ projections=@((Proj-Measure $measureTable $measure)) } }
    New-Visual 'donutChart' $qs @{X=$x;Y=$y;W=$w;H=$h;Z=$z}
}
function TreemapVisual($x,$y,$w,$h,$z,$table,$axisCol,$measureTable,$measure,$title) {
    # treemap roles: Group (category) + Values (measure); palette from theme
    $qs = @{ Group=@{ projections=@((Proj-Col $table $axisCol)) }; Values=@{ projections=@((Proj-Measure $measureTable $measure)) } }
    New-Visual 'treemap' $qs @{X=$x;Y=$y;W=$w;H=$h;Z=$z}
}
function MatrixVisual($x,$y,$w,$h,$z,$rowTable,$rowCol,$colTable,$colCol,$measureTable,$measure,$title) {
    $qs = @{
        Rows=@{ projections=@((Proj-Col $rowTable $rowCol)) }
        Columns=@{ projections=@((Proj-Col $colTable $colCol)) }
        Values=@{ projections=@((Proj-Measure $measureTable $measure)) }
    }
    New-Visual 'pivotTable' $qs @{X=$x;Y=$y;W=$w;H=$h;Z=$z}
}
function SlicerVisual($x,$y,$w,$h,$z,$table,$field,$title) {
    $qs = @{ Values=@{ projections=@((Proj-Col $table $field)) } }
    New-Visual 'slicer' $qs @{X=$x;Y=$y;W=$w;H=$h;Z=$z}
}

function Write-Report($reportName, $pages) {
    $dir = Join-Path $Root "$reportName.Report"
    New-Item -ItemType Directory -Force -Path (Join-Path $dir '.pbi'), (Join-Path $dir 'definition\pages'), (Join-Path $dir 'StaticResources\SharedResources\BaseThemes'), (Join-Path $dir 'StaticResources\RegisteredResources') | Out-Null
    Write-Utf8 (Join-Path $dir '.platform') (@{
        '$schema' = 'https://developer.microsoft.com/json-schemas/fabric/gitIntegration/platformProperties/2.0.0/schema.json'
        metadata = @{ type='Report'; displayName=$reportName }
        config = @{ version='2.0'; logicalId=(New-GuidStr) }
    } | ConvertTo-Json -Depth 6)
    Write-Utf8 (Join-Path $dir '.pbi\localSettings.json') (@{ version='1.0' } | ConvertTo-Json)
    Write-Utf8 (Join-Path $dir 'definition.pbir') (@{
        version='4.0'
        datasetReference = @{ byPath = @{ path = "../$ModelName.SemanticModel" } }
    } | ConvertTo-Json -Depth 6)

    # page ids first: each page gets its own branded background image
    $pageMeta = @()
    $pageNum = 0
    foreach ($pg in $pages) {
        $pageNum++
        $pageId = 'pg{0:D2}{1}' -f $pageNum, ($pg.Id -replace '[^A-Za-z0-9]', '')
        $pageMeta += @{ PageId = $pageId; Page = $pg }
    }
    $imgItems = @()
    foreach ($pm in $pageMeta) {
        $bgName = "bg-$($pm.PageId).png"
        $src = Join-Path $BrandDir $bgName
        if (-not (Test-Path $src)) { throw "missing brand background: $src (run node tools\build-brand-assets.mjs)" }
        Copy-Item $src (Join-Path $dir "StaticResources\RegisteredResources\$bgName") -Force
        # item name MUST include the extension and equal page.json's ItemName,
        # otherwise Desktop silently ignores the page background image
        $imgItems += @{ name = $bgName; path = $bgName; type = 'Image' }
    }

    Write-Utf8 (Join-Path $dir 'definition\report.json') (@{
        '$schema' = 'https://developer.microsoft.com/json-schemas/fabric/item/report/definition/report/3.5.0/schema.json'
        themeCollection = @{ baseTheme = @{ name='SunBuggyDusk'; reportVersionAtImport=@{visual='2.16.0'; report='3.5.0'; page='2.4.0'}; type='SharedResources' } }
        objects = @{ section = @(@{ properties = @{ verticalAlignment = @{ expr = @{ Literal = @{ Value = "'Top'" } } } } }) }
        resourcePackages = @(
            @{ name='SharedResources'; type='SharedResources'; items=@(@{ name='SunBuggyDusk'; path='BaseThemes/SunBuggyDusk.json'; type='BaseTheme' }) },
            @{ name='RegisteredResources'; type='RegisteredResources'; items=$imgItems }
        )
        settings = @{ useStylableVisualContainerHeader=$true; exportDataMode='AllowSummarized'; defaultDrillFilterOtherVisuals=$true; allowChangeFilterTypes=$true; useEnhancedTooltips=$true; useDefaultAggregateDisplayName=$true }
    } | ConvertTo-Json -Depth 8)
    Write-Utf8 (Join-Path $dir 'definition\version.json') (@{
        '$schema'='https://developer.microsoft.com/json-schemas/fabric/item/report/definition/versionMetadata/1.0.0/schema.json'; version='2.0.0'
    } | ConvertTo-Json)
    Write-Utf8 (Join-Path $dir 'StaticResources\SharedResources\BaseThemes\SunBuggyDusk.json') $BrandThemeJson

    $pageIds = @()
    foreach ($pm in $pageMeta) {
        $pageId = $pm.PageId; $pg = $pm.Page
        $pageIds += $pageId
        $bgName = "bg-$pageId.png"
        $pdir = Join-Path $dir "definition\pages\$pageId"
        New-Item -ItemType Directory -Force -Path (Join-Path $pdir 'visuals') | Out-Null
        Write-Utf8 (Join-Path $pdir 'page.json') (@{
            '$schema'='https://developer.microsoft.com/json-schemas/fabric/item/report/definition/page/2.2.0/schema.json'
            name=$pageId; displayName=$pg.DisplayName; displayOption='FitToPage'; height=1080; width=1920
            objects = @{ background = @(@{ properties = @{
                image = @{ image = @{
                    name = @{ expr = @{ Literal = @{ Value = "'$bgName'" } } }
                    url  = @{ expr = @{ ResourcePackageItem = @{ PackageName='RegisteredResources'; PackageType=1; ItemName=$bgName } } }
                    scaling = @{ expr = @{ Literal = @{ Value = "'Normal'" } } }
                } }
                transparency = @{ expr = @{ Literal = @{ Value = '0D' } } }
            } }) }
        } | ConvertTo-Json -Depth 12)
        $visNum = 0
        foreach ($vis in $pg.Visuals) {
            $visNum++
            $vid = 'v{0:D2}Visual{1}' -f $visNum, ($vis.Id -replace '[^A-Za-z0-9]', '')
            $vis.Json.name = $vid
            Write-Utf8 (Join-Path $pdir "visuals\$vid\visual.json") ($vis.Json | ConvertTo-Json -Depth 12)
        }
        Write-Host "  report $reportName page '$($pg.DisplayName)' ($($pg.Visuals.Count) visuals)"
    }
    Write-Utf8 (Join-Path $dir 'definition\pages\pages.json') (@{
        '$schema'='https://developer.microsoft.com/json-schemas/fabric/item/report/definition/pagesMetadata/1.1.0/schema.json'
        pageOrder=$pageIds; activePageName=$pageIds[0]
    } | ConvertTo-Json -Depth 5)
}

$W = 1920; $H = 1080
function Page($id, $name, $visuals) { @{ Id=$id; DisplayName=$name; Visuals=$visuals } }

# --- Employee Tips ---
$script:TopicAccent = '#FFD21F'   # Sun Yellow
Write-Report 'employee-tips' @(
    (Page 'tips-overview' 'Overview' @(
        (MeasureCardVisual 40 40 280 170 0 'fact_tips' 'Total Tips USD' 'Total Tips USD'),
        (MeasureCardVisual 340 40 280 170 1 'fact_tips' 'Avg Tip % of Ticket' 'Avg Tip % of Ticket'),
        (MeasureCardVisual 640 40 280 170 2 'fact_tips' 'Tips per Booking' 'Tips per Booking'),
        (MeasureCardVisual 940 40 280 170 3 'fact_tips' 'Tip Count' 'Tip Count'),
        (SlicerVisual 1240 40 300 170 4 'dim_date' 'Year' 'Year'),
        (AreaVisual 40 240 900 380 5 'dim_date' 'YearMonth' 'fact_tips' 'Total Tips USD' 'Tips by Month'),
        (BarVisual 980 240 900 380 6 'dim_location' 'LocationName' 'fact_tips' 'Total Tips USD' 'Tips by Location'),
        (DonutVisual 40 650 900 380 7 'dim_role' 'RoleName' 'fact_tips' 'Total Tips USD' 'Tips by Role'),
        (MatrixVisual 980 650 900 380 8 'dim_location' 'LocationName' 'dim_date' 'Year' 'fact_tips' 'Total Tips USD' 'Tips: Location x Year')
    )),
    (Page 'tips-tours' 'Tours & Revenue' @(
        (BarVisual 40 40 900 460 0 'dim_tour' 'TourName' 'fact_tips' 'Total Tips USD' 'Tips by Tour'),
        (BarVisual 980 40 900 460 1 'dim_tour' 'TourName' 'fact_tips' 'Avg Tip % of Ticket' 'Avg Tip % by Tour'),
        (MatrixVisual 40 540 1840 460 2 'dim_tour' 'TourName' 'dim_date' 'Year' 'fact_tips' 'Total Tips USD' 'Tips by Tour x Year'),
        (SlicerVisual 1560 40 320 170 3 'dim_date' 'Year' 'Year')
    )),
    (Page 'tips-payment' 'Payment & Pooling' @(
        (DonutVisual 40 40 900 460 0 'dim_payment_method' 'PaymentMethodName' 'fact_tips' 'Total Tips USD' 'Tips by Payment Method'),
        (BarVisual 980 40 900 460 1 'dim_tip_source' 'TipSourceName' 'fact_tips' 'Total Tips USD' 'Tips by Source'),
        (MeasureCardVisual 40 540 440 170 2 'fact_tips' 'Direct Tips USD' 'Direct Tips USD'),
        (MeasureCardVisual 500 540 440 170 3 'fact_tips' 'Pooled Tips USD' 'Pooled Tips USD'),
        (LineVisual 980 540 900 460 4 'dim_date' 'YearMonth' 'fact_tips' 'Direct Tips USD' 'Direct Tips by Month'),
        (SlicerVisual 1560 40 320 170 5 'dim_date' 'Year' 'Year')
    ))
)

# --- Repair Schedule ---
$script:TopicAccent = '#FF8A1F'   # Blaze Orange
Write-Report 'repair-schedule' @(
    (Page 'repair-overview' 'Overview' @(
        (MeasureCardVisual 40 40 280 170 0 'fact_work_orders' 'Work Orders' 'Work Orders'),
        (MeasureCardVisual 340 40 280 170 1 'fact_work_orders' 'Total Repair Cost USD' 'Repair Cost USD'),
        (MeasureCardVisual 640 40 280 170 2 'fact_work_orders' 'MTTR Hours' 'MTTR Hours'),
        (MeasureCardVisual 940 40 280 170 3 'fact_work_orders' 'Total Downtime Hours' 'Downtime Hours'),
        (SlicerVisual 1240 40 300 170 4 'dim_date' 'Year' 'Year'),
        (BarVisual 40 240 900 380 5 'dim_date' 'YearMonth' 'fact_work_orders' 'Work Orders' 'Work Orders by Month' $false),
        (BarVisual 980 240 900 380 6 'dim_work_type' 'WorkTypeName' 'fact_work_orders' 'Total Repair Cost USD' 'Cost by Work Type'),
        (DonutVisual 40 650 900 380 7 'dim_work_order_status' 'StatusName' 'fact_work_orders' 'Work Orders' 'Work Orders by Status'),
        (MatrixVisual 980 650 900 380 8 'dim_work_type' 'WorkTypeName' 'dim_priority' 'PriorityName' 'fact_work_orders' 'Work Orders' 'Work Orders: Type x Priority')
    )),
    (Page 'repair-reliability' 'Reliability' @(
        (TreemapVisual 40 40 900 460 0 'dim_repair_category' 'RepairCategoryName' 'fact_work_orders' 'Work Orders' 'Work Orders by Category'),
        (BarVisual 980 40 900 460 1 'dim_failure_code' 'FailureCode' 'fact_work_orders' 'Work Orders' 'Top Failure Codes'),
        (MatrixVisual 40 540 1840 460 2 'dim_vehicle' 'VehicleCode' 'dim_date' 'YearMonth' 'fact_work_orders' 'Total Downtime Hours' 'Downtime Hours: Vehicle x Month'),
        (SlicerVisual 1560 40 320 170 3 'dim_date' 'Year' 'Year')
    )),
    (Page 'repair-operations' 'Operations & Cost' @(
        (MeasureCardVisual 40 40 280 170 0 'fact_work_orders' 'Parts Pending Backlog' 'Parts Pending'),
        (MeasureCardVisual 340 40 280 170 1 'fact_work_orders' 'Corrective Share' 'Corrective Share'),
        (MeasureCardVisual 640 40 280 170 2 'fact_work_orders' 'Warranty Recovery USD' 'Warranty Recovery USD'),
        (BarVisual 980 40 900 460 3 'dim_priority' 'PriorityName' 'fact_work_orders' 'Work Orders' 'Work Orders by Priority'),
        (MatrixVisual 40 240 900 760 4 'dim_technician' 'FullName' 'dim_work_type' 'WorkTypeName' 'fact_work_orders' 'Work Orders' 'Workload: Technician x Type'),
        (MatrixVisual 980 540 900 460 5 'dim_vehicle' 'VehicleCode' 'dim_date' 'Year' 'fact_work_orders' 'Total Repair Cost USD' 'Repair Cost: Vehicle x Year'),
        (SlicerVisual 1560 40 320 170 6 'dim_date' 'Year' 'Year')
    ))
)

# --- Parts Ordered ---
$script:TopicAccent = '#2EC4B6'   # Cactus Teal
Write-Report 'parts-ordered' @(
    (Page 'parts-overview' 'Overview' @(
        (MeasureCardVisual 40 40 280 170 0 'fact_po_lines' 'Total Ordered Value USD' 'Ordered Value USD'),
        (MeasureCardVisual 340 40 280 170 1 'fact_po_lines' 'Fill Rate' 'Fill Rate'),
        (MeasureCardVisual 640 40 280 170 2 'fact_po_lines' 'Avg Lead Time Days' 'Avg Lead Days'),
        (MeasureCardVisual 940 40 280 170 3 'fact_po_lines' 'Purchase Orders' 'Purchase Orders'),
        (SlicerVisual 1240 40 300 170 4 'dim_date' 'Year' 'Year'),
        (LineVisual 40 240 900 380 5 'dim_date' 'YearMonth' 'fact_po_lines' 'Total Ordered Value USD' 'Ordered Value by Month'),
        (TreemapVisual 980 240 900 380 6 'dim_part_category' 'CategoryName' 'fact_po_lines' 'Total Ordered Value USD' 'Spend by Category'),
        (DonutVisual 40 650 900 380 7 'dim_po_status' 'StatusName' 'fact_po_lines' 'Purchase Orders' 'POs by Status'),
        (BarVisual 980 650 900 380 8 'dim_purchase_order' 'OrderTypeName' 'fact_po_lines' 'Total Ordered Value USD' 'Value by Order Type')
    )),
    (Page 'parts-suppliers' 'Suppliers' @(
        (MatrixVisual 40 40 1840 500 0 'dim_supplier' 'SupplierName' 'dim_date' 'Year' 'fact_po_lines' 'Total Ordered Value USD' 'Supplier Spend x Year'),
        (BarVisual 40 580 900 420 1 'dim_supplier' 'SupplierName' 'fact_po_lines' 'Avg Lead Time Days' 'Avg Lead Time by Supplier'),
        (BarVisual 980 580 900 420 2 'dim_supplier' 'SupplierName' 'fact_po_lines' 'Fill Rate' 'Fill Rate by Supplier'),
        (SlicerVisual 1560 40 320 170 3 'dim_date' 'Year' 'Year')
    )),
    (Page 'parts-workorders' 'Work-Order Linkage' @(
        (MeasureCardVisual 40 40 280 170 0 'fact_po_lines' 'Allocated PO Lines' 'Allocated Lines'),
        (MeasureCardVisual 340 40 280 170 1 'fact_po_lines' 'Emergency Spend Share' 'Emergency Share'),
        (BarVisual 640 40 1240 170 2 'dim_part_category' 'CategoryName' 'fact_po_lines' 'Allocated PO Lines' 'Allocated Lines by Category'),
        (BarVisual 40 240 900 380 3 'dim_supplier' 'SupplierName' 'fact_po_lines' 'Total Ordered Value USD' 'Supplier Spend'),
        (MatrixVisual 980 240 900 380 4 'dim_part_category' 'CategoryName' 'dim_supplier' 'SupplierName' 'fact_po_lines' 'Total Ordered Value USD' 'Spend: Category x Supplier'),
        (BarVisual 40 650 900 380 5 'dim_part' 'PartName' 'fact_po_lines' 'Total Ordered Value USD' 'Top Parts by Spend'),
        (BarVisual 980 650 900 380 6 'dim_part' 'PartName' 'fact_po_lines' 'Avg Unit Cost USD' 'Avg Unit Cost by Part')
    ))
)

# --- Vehicle Telematics ---
$script:TopicAccent = '#4CC9F0'   # Dune Sky
Write-Report 'vehicle-telematics' @(
    (Page 'telematics-overview' 'Overview' @(
        (MeasureCardVisual 40 40 280 170 0 'fact_trips' 'Trips' 'Trips'),
        (MeasureCardVisual 340 40 280 170 1 'fact_trips' 'Total Distance Km' 'Distance Km'),
        (MeasureCardVisual 640 40 280 170 2 'fact_trips' 'Avg Safety Score' 'Avg Safety Score'),
        (MeasureCardVisual 940 40 280 170 3 'fact_daily_vehicle_summary' 'Avg Utilization %' 'Utilisation %'),
        (SlicerVisual 1240 40 300 170 4 'dim_date' 'Year' 'Year'),
        (LineVisual 40 240 900 380 5 'dim_date' 'YearMonth' 'fact_trips' 'Trips' 'Trips by Month'),
        (LineVisual 980 240 900 380 6 'dim_date' 'YearMonth' 'fact_trips' 'Total Distance Km' 'Distance by Month'),
        (DonutVisual 40 650 900 380 7 'dim_trip_purpose' 'TripPurposeName' 'fact_trips' 'Trips' 'Trips by Purpose'),
        (BarVisual 980 650 900 380 8 'dim_weather_condition' 'WeatherConditionName' 'fact_trips' 'Avg Safety Score' 'Safety Score by Weather')
    )),
    (Page 'telematics-safety' 'Safety' @(
        (MeasureCardVisual 40 40 280 170 0 'fact_trips' 'Harsh Events per 100 km' 'Harsh / 100 km'),
        (MeasureCardVisual 340 40 280 170 1 'fact_events' 'Safety Events' 'Safety Events'),
        (BarVisual 640 40 1240 170 2 'dim_driver' 'SkillTier' 'fact_trips' 'Avg Safety Score' 'Safety Score by Skill Tier'),
        (MatrixVisual 40 240 900 760 3 'dim_driver' 'FullName' 'dim_date' 'Year' 'fact_trips' 'Harsh Events' 'Harsh Events: Driver x Year'),
        (BarVisual 980 240 900 380 4 'dim_event_type' 'EventTypeName' 'fact_events' 'Safety Events' 'Events by Type'),
        (BarVisual 980 650 900 380 5 'dim_geofence_zone' 'ZoneName' 'fact_trips' 'Harsh Events per 100 km' 'Harsh Rate by Zone')
    )),
    (Page 'telematics-fleet' 'Fleet & Zones' @(
        (MatrixVisual 40 40 1840 500 0 'dim_vehicle' 'VehicleCode' 'dim_date' 'YearMonth' 'fact_daily_vehicle_summary' 'Avg Utilization %' 'Utilisation %: Vehicle x Month'),
        (BarVisual 40 580 900 420 1 'dim_vehicle' 'VehicleClass' 'fact_trips' 'Fuel per Trip L' 'Fuel per Trip by Class'),
        (BarVisual 980 580 900 420 2 'dim_terrain' 'TerrainName' 'fact_trips' 'Trips' 'Trips by Terrain'),
        (SlicerVisual 1560 40 320 170 3 'dim_date' 'Year' 'Year')
    ))
)

# --- Employee Scheduling ---
$script:TopicAccent = '#B79CFF'   # Dusk Violet
Write-Report 'employee-scheduling' @(
    (Page 'scheduling-overview' 'Overview' @(
        (MeasureCardVisual 40 40 280 170 0 'fact_shifts' 'Actual Hours' 'Actual Hours'),
        (MeasureCardVisual 340 40 280 170 1 'fact_shifts' 'Labor Cost USD' 'Labor Cost USD'),
        (MeasureCardVisual 640 40 280 170 2 'fact_shifts' 'Overtime Share %' 'Overtime Share'),
        (MeasureCardVisual 940 40 280 170 3 'fact_shifts' 'Absence Rate %' 'Absence Rate'),
        (SlicerVisual 1240 40 300 170 4 'dim_date' 'Year' 'Year'),
        (LineVisual 40 240 900 380 5 'dim_date' 'YearMonth' 'fact_shifts' 'Actual Hours' 'Actual Hours by Month'),
        (BarVisual 980 240 900 380 6 'dim_role' 'RoleName' 'fact_shifts' 'Actual Hours' 'Hours by Role'),
        (DonutVisual 40 650 900 380 7 'dim_shift_status' 'StatusName' 'fact_shifts' 'Shifts Worked' 'Worked Shifts by Status'),
        (MatrixVisual 980 650 900 380 8 'dim_location' 'LocationName' 'dim_date' 'Year' 'fact_shifts' 'Actual Hours' 'Hours: Location x Year')
    )),
    (Page 'scheduling-overtime' 'Overtime & Cost' @(
        (BarVisual 40 40 900 460 0 'dim_employee' 'FullName' 'fact_shifts' 'Overtime Hours' 'Overtime Hours by Employee'),
        (BarVisual 980 40 900 460 1 'dim_role' 'RoleName' 'fact_shifts' 'Blended Wage USD/hr' 'Blended Wage by Role'),
        (LineVisual 40 540 900 460 2 'dim_date' 'YearMonth' 'fact_shifts' 'Overtime Hours' 'Overtime by Month'),
        (MatrixVisual 980 540 900 460 3 'dim_location' 'LocationName' 'dim_date' 'YearMonth' 'fact_daily_labor_summary' 'Avg Daily Utilisation %' 'Labor Utilisation: Location x Month'),
        (SlicerVisual 1560 40 320 170 4 'dim_date' 'Year' 'Year')
    )),
    (Page 'scheduling-reliability' 'Absence & Coverage' @(
        (MatrixVisual 40 40 1840 500 0 'dim_employee' 'FullName' 'dim_shift_status' 'StatusName' 'fact_shifts' 'Schedule Utilisation %' 'Shift Outcomes: Employee x Status'),
        (BarVisual 40 580 900 420 1 'dim_location' 'LocationName' 'fact_daily_labor_summary' 'Avg Daily Utilisation %' 'Labor Utilisation by Location'),
        (BarVisual 980 580 900 420 2 'dim_shift_type' 'ShiftName' 'fact_shifts' 'Actual Hours' 'Hours by Shift Type'),
        (SlicerVisual 1560 40 320 170 3 'dim_date' 'Year' 'Year')
    ))
)

# --- Executive Overview (cross-topic, same combined model) ---
$script:TopicAccent = $null      # mixed: one brand colour per topic below
Write-Report 'overview' @(
    (Page 'overview-home' 'Business at a Glance' @(
        (MeasureCardVisual 40 40 280 170 0 'fact_tips' 'Total Tips USD' 'Tips USD'),
        (MeasureCardVisual 340 40 280 170 1 'fact_work_orders' 'Total Repair Cost USD' 'Repair Cost USD'),
        (MeasureCardVisual 640 40 280 170 2 'fact_trips' 'Trips' 'Trips'),
        (MeasureCardVisual 940 40 280 170 3 'fact_shifts' 'Labor Cost USD' 'Labor Cost USD'),
        (MeasureCardVisual 1240 40 280 170 4 'fact_po_lines' 'Total Ordered Value USD' 'Parts Ordered USD'),
        (AreaVisual 40 240 900 380 5 'dim_date' 'YearMonth' 'fact_tips' 'Total Tips USD' 'Tips by Month' '#FFD21F'),
        (LineVisual 980 240 900 380 6 'dim_date' 'YearMonth' 'fact_work_orders' 'Total Repair Cost USD' 'Repair Cost by Month' '#FF8A1F'),
        (LineVisual 40 650 900 380 7 'dim_date' 'YearMonth' 'fact_trips' 'Trips' 'Trips by Month' '#4CC9F0'),
        (LineVisual 980 650 900 380 8 'dim_date' 'YearMonth' 'fact_shifts' 'Actual Hours' 'Labor Hours by Month' '#B79CFF')
    ))
)

Write-Host ''
Write-Host 'PBIP generation complete: sunbuggy.pbip'
