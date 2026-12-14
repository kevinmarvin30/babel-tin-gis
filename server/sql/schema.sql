-- Bangka Belitung Tin Mining & Environmental Analysis Dashboard
-- MySQL 8.0.16+ or MariaDB 10.4+. Run with "npm run db:init", or import into an existing database.
-- Uploaded files (GeoTIFF, GeoJSON, tables) stay on disk in UPLOAD_DIR; the database holds their metadata and the typed statistics.

CREATE TABLE IF NOT EXISTS datasets (
  id            CHAR(36)     NOT NULL,
  name          VARCHAR(255) NOT NULL,
  role          VARCHAR(40)  NOT NULL COMMENT 'What the dataset represents, e.g. mining_footprint or ndvi',
  kind          ENUM('vector', 'raster', 'table') NOT NULL,
  format        VARCHAR(20)  NOT NULL,
  source        VARCHAR(1000) NOT NULL DEFAULT '',
  year          SMALLINT     NULL,
  status        ENUM('processing', 'ready', 'error') NOT NULL DEFAULT 'processing',
  is_sample     BOOLEAN      NOT NULL DEFAULT FALSE,
  file_name     VARCHAR(255) NULL,
  file_size     BIGINT UNSIGNED NULL,
  uploaded_at   DATETIME(3)  NOT NULL COMMENT 'UTC',
  detail        JSON         NOT NULL COMMENT 'Full client record: metadata, column mapping, style',
  updated_at    TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_datasets_role_year (role, year)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4;

-- NULL means "not reported". It is never stored as 0.
CREATE TABLE IF NOT EXISTS tin_exports (
  dataset_id CHAR(36)       NOT NULL,
  year       SMALLINT       NOT NULL,
  month      TINYINT        NOT NULL,
  volume_kg  DECIMAL(18, 3) NULL,
  value_usd  DECIMAL(18, 2) NULL,
  PRIMARY KEY (dataset_id, year, month),
  KEY idx_exports_period (year, month),
  CONSTRAINT chk_exports_month CHECK (month BETWEEN 1 AND 12),
  CONSTRAINT fk_exports_dataset FOREIGN KEY (dataset_id) REFERENCES datasets (id) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4;

CREATE TABLE IF NOT EXISTS tree_cover_loss (
  id         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  dataset_id CHAR(36)       NOT NULL,
  loss_type  ENUM('all', 'primary') NOT NULL,
  region     VARCHAR(160)   NULL COMMENT 'Regency or city; NULL for a provincial total',
  year       SMALLINT       NOT NULL,
  area_ha    DECIMAL(16, 4) NULL,
  PRIMARY KEY (id),
  KEY idx_loss_dataset (dataset_id, year),
  CONSTRAINT fk_loss_dataset FOREIGN KEY (dataset_id) REFERENCES datasets (id) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4;

CREATE TABLE IF NOT EXISTS tree_cover_extent (
  id         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  dataset_id CHAR(36)       NOT NULL,
  region     VARCHAR(160)   NULL,
  area_ha    DECIMAL(16, 4) NOT NULL,
  PRIMARY KEY (id),
  KEY idx_extent_dataset (dataset_id),
  CONSTRAINT fk_extent_dataset FOREIGN KEY (dataset_id) REFERENCES datasets (id) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4;

CREATE TABLE IF NOT EXISTS population (
  id              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  dataset_id      CHAR(36)       NOT NULL,
  region          VARCHAR(160)   NOT NULL,
  year            SMALLINT       NULL,
  population      DECIMAL(14, 2) NOT NULL,
  growth_percent  DECIMAL(8, 4)  NULL,
  density_per_km2 DECIMAL(12, 4) NULL,
  PRIMARY KEY (id),
  KEY idx_population_dataset (dataset_id),
  CONSTRAINT fk_population_dataset FOREIGN KEY (dataset_id) REFERENCES datasets (id) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4;

CREATE TABLE IF NOT EXISTS analyses (
  id         CHAR(36)      NOT NULL,
  operation  VARCHAR(120)  NOT NULL,
  inputs     JSON          NOT NULL,
  parameters JSON          NOT NULL,
  summary    VARCHAR(2000) NOT NULL DEFAULT '',
  is_sample  BOOLEAN       NOT NULL DEFAULT FALSE,
  created_at DATETIME(3)   NOT NULL COMMENT 'UTC',
  PRIMARY KEY (id),
  KEY idx_analyses_created (created_at)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4;
