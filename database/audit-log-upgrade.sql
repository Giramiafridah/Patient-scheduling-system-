-- Apply once to add the application activity audit trail. Safe to rerun.
CREATE TABLE IF NOT EXISTS audit_events (
    AuditEventID bigint(20) NOT NULL AUTO_INCREMENT,
    ActorUserID int(11) DEFAULT NULL,
    ActorUsername varchar(50) NOT NULL,
    ActorEmail varchar(255) DEFAULT NULL,
    ActorRole varchar(50) NOT NULL,
    Action varchar(100) NOT NULL,
    EntityType varchar(80) NOT NULL,
    EntityID varchar(64) DEFAULT NULL,
    Details text DEFAULT NULL,
    IpAddress varchar(45) DEFAULT NULL,
    UserAgent varchar(255) DEFAULT NULL,
    CreatedAt timestamp NOT NULL DEFAULT current_timestamp(),
    PRIMARY KEY (AuditEventID),
    KEY idx_audit_events_created (CreatedAt, AuditEventID),
    KEY idx_audit_events_actor (ActorUserID, CreatedAt),
    KEY idx_audit_events_entity (EntityType, EntityID, CreatedAt),
    CONSTRAINT audit_events_ibfk_actor FOREIGN KEY (ActorUserID) REFERENCES users (UserID) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
