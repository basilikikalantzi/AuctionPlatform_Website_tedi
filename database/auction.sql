-- Database schema for the auction platform. Includes tables for auctions, users, bids, categories, messages, and views.
-- Designed for MySQL 8.0 and above.
-- Uses utf8mb4 character set and UTC timezone.
SET NAMES utf8mb4;
SET time_zone = '+00:00';

-- Create the database if it doesn't already exist
CREATE DATABASE IF NOT EXISTS auction_db
  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE auction_db;

-- =========================
-- Remove old views first, since tables may depend on them
-- =========================
DROP VIEW IF EXISTS vw_reco_training;
DROP VIEW IF EXISTS vw_user_item_interactions;
DROP VIEW IF EXISTS vw_user_activity;
DROP VIEW IF EXISTS vw_auction_stats;

-- =========================
-- Drop tables in order from child to parent to avoid foreign key issues
-- =========================
DROP TABLE IF EXISTS recommender_data;
DROP TABLE IF EXISTS messages;
DROP TABLE IF EXISTS auction_categories;
DROP TABLE IF EXISTS bids;
DROP TABLE IF EXISTS `views`;      -- page-views table (not an SQL VIEW)
DROP TABLE IF EXISTS auctions;
DROP TABLE IF EXISTS categories;
DROP TABLE IF EXISTS users;
DROP TABLE IF EXISTS locations;

-- =========================
-- Table for storing location details
-- =========================
CREATE TABLE locations (
  id INT AUTO_INCREMENT PRIMARY KEY,
  country   VARCHAR(100) NOT NULL,
  city      VARCHAR(100) NOT NULL,
  address   TEXT NOT NULL,
  latitude  DECIMAL(9,6) NULL,
  longitude DECIMAL(9,6) NULL,
  INDEX idx_locations_country_city (country, city)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- =========================
-- Table for user accounts and profiles
-- =========================
CREATE TABLE users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  username       VARCHAR(50)  NOT NULL UNIQUE,
  password_hash  VARCHAR(255) NOT NULL,
  email          VARCHAR(100),
  first_name     VARCHAR(50),
  last_name      VARCHAR(50),
  phone          VARCHAR(20),
  feedback_score INT NULL,                  -- Seller/Bidder rating from XML
  location_id    INT NULL,
  afm            VARCHAR(20),
  role           ENUM('visitor','bidder','seller','admin') NOT NULL DEFAULT 'visitor',
  approved       BOOLEAN NOT NULL DEFAULT FALSE,
  created_at     TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_users_location
    FOREIGN KEY (location_id) REFERENCES locations(id)
    ON DELETE SET NULL ON UPDATE CASCADE,
  INDEX idx_users_role_created (role, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- =========================
-- Table for auction categories
-- =========================
CREATE TABLE categories (
  id   INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  CONSTRAINT uq_categories_name UNIQUE (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- =========================
-- Table for auction listings
-- =========================
CREATE TABLE auctions (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  external_item_id VARCHAR(64) UNIQUE,
  title          VARCHAR(255) NOT NULL,
  description    MEDIUMTEXT,
  current_price  DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  buy_price      DECIMAL(10,2) NULL,
  first_bid      DECIMAL(10,2) NOT NULL,
  number_of_bids INT NOT NULL DEFAULT 0,
  started DATETIME NOT NULL,
  ends    DATETIME NOT NULL,
  seller_id   INT NOT NULL,
  location_id INT NOT NULL,
  CONSTRAINT fk_auctions_seller
    FOREIGN KEY (seller_id) REFERENCES users(id)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_auctions_location
    FOREIGN KEY (location_id) REFERENCES locations(id)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CHECK (current_price >= 0),
  CHECK (buy_price IS NULL OR buy_price >= first_bid),
  CHECK (started < ends),
  INDEX idx_auctions_started (started),
  INDEX idx_auctions_ends (ends),
  INDEX idx_auctions_seller (seller_id),
  INDEX idx_auctions_location (location_id),
  FULLTEXT KEY ft_auctions_text (title, description)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- =========================
-- Table linking auctions to their categories
-- =========================
CREATE TABLE auction_categories (
  auction_id  BIGINT NOT NULL,
  category_id INT    NOT NULL,
  PRIMARY KEY (auction_id, category_id),
  CONSTRAINT fk_ac_auction
    FOREIGN KEY (auction_id) REFERENCES auctions(id)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_ac_category
    FOREIGN KEY (category_id) REFERENCES categories(id)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  INDEX idx_ac_category (category_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- =========================
-- Table for bids placed on auctions
-- =========================
CREATE TABLE bids (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  auction_id BIGINT NOT NULL,
  bidder_id  INT    NOT NULL,
  amount DECIMAL(10,2) NOT NULL,
  time   DATETIME NOT NULL,
  CONSTRAINT fk_bids_auction
    FOREIGN KEY (auction_id) REFERENCES auctions(id)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_bids_bidder
    FOREIGN KEY (bidder_id)  REFERENCES users(id)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CHECK (amount >= 0),
  INDEX idx_bids_auction_time (auction_id, time),
  INDEX idx_bids_bidder_time (bidder_id, time),
  INDEX idx_bids_time (time)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- =========================
-- Table for tracking page views of auction details
-- =========================
CREATE TABLE `views` (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  user_id    INT    NOT NULL,
  auction_id BIGINT NOT NULL,
  viewed_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  session_id  VARCHAR(64)  NULL,
  user_agent  VARCHAR(255) NULL,
  ip          VARBINARY(16) NULL,  -- IPv4/IPv6
  CONSTRAINT fk_views_user
    FOREIGN KEY (user_id) REFERENCES users(id)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_views_auction
    FOREIGN KEY (auction_id) REFERENCES auctions(id)
    ON DELETE CASCADE ON UPDATE CASCADE,
  INDEX idx_views_user_time (user_id, viewed_at),
  INDEX idx_views_item_time (auction_id, viewed_at),
  INDEX idx_views_item_user_time (auction_id, user_id, viewed_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- =========================
-- Table for messages between users. Keeps history even if user or auction is deleted.
-- =========================
CREATE TABLE messages (
  id              BIGINT AUTO_INCREMENT PRIMARY KEY,
  auction_id      BIGINT NULL,
  sender_id       INT NULL,
  receiver_id     INT NULL,
  subject         VARCHAR(150) NOT NULL,
  body            TEXT NOT NULL,
  created_at      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  read_at         TIMESTAMP NULL,
  deleted_by_sender   BOOLEAN NOT NULL DEFAULT FALSE,
  deleted_by_receiver BOOLEAN NOT NULL DEFAULT FALSE,
  CONSTRAINT fk_msg_auction
    FOREIGN KEY (auction_id) REFERENCES auctions(id)
    ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT fk_msg_sender
    FOREIGN KEY (sender_id)  REFERENCES users(id)
    ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT fk_msg_receiver
    FOREIGN KEY (receiver_id) REFERENCES users(id)
    ON DELETE SET NULL ON UPDATE CASCADE,
  INDEX idx_messages_receiver_created (receiver_id, created_at),
  INDEX idx_messages_sender_created   (sender_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- =========================
-- Table for storing recommender system data (optional, for experiments)
-- =========================
CREATE TABLE recommender_data (
  user_id    INT    NOT NULL,
  auction_id BIGINT NOT NULL,
  rating     FLOAT,
  PRIMARY KEY (user_id, auction_id),
  CONSTRAINT fk_rd_user
    FOREIGN KEY (user_id) REFERENCES users(id)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_rd_auction
    FOREIGN KEY (auction_id) REFERENCES auctions(id)
    ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- =========================
-- Triggers to keep auction current price and number of bids up to date
-- =========================
DELIMITER $$

CREATE TRIGGER trg_bids_after_insert
AFTER INSERT ON bids
FOR EACH ROW
BEGIN
  UPDATE auctions
  SET number_of_bids = number_of_bids + 1,
      current_price = GREATEST(COALESCE(current_price, 0.00), NEW.amount)
  WHERE id = NEW.auction_id;
END $$

CREATE TRIGGER trg_bids_after_delete
AFTER DELETE ON bids
FOR EACH ROW
BEGIN
  UPDATE auctions a
  LEFT JOIN (
    SELECT auction_id,
           COALESCE(MAX(amount), 0.00) AS max_amount,
           COUNT(*) AS cnt
    FROM bids
    WHERE auction_id = OLD.auction_id
  ) b ON a.id = b.auction_id
  SET a.current_price = GREATEST(COALESCE(b.max_amount,0.00), a.first_bid),
      a.number_of_bids = COALESCE(b.cnt, 0)
  WHERE a.id = OLD.auction_id;
END $$

DELIMITER ;

-- ======================================================
-- Helper views for analytics and recommendations
-- ======================================================

-- View: Auction stats (bids, bidders, views, last events)
CREATE VIEW vw_auction_stats AS
WITH
  b AS (
    SELECT
      auction_id,
      COUNT(*)                   AS bid_count,
      COUNT(DISTINCT bidder_id)  AS unique_bidders,
      MAX(time)                  AS last_bid_at,
      MAX(amount)                AS max_bid_amount
    FROM bids
    GROUP BY auction_id
  ),
  v AS (
    SELECT
      auction_id,
      COUNT(*)                   AS view_count,
      COUNT(DISTINCT user_id)    AS unique_viewers,
      MAX(viewed_at)             AS last_view_at
    FROM `views`
    GROUP BY auction_id
  )
SELECT
  a.id              AS auction_id,
  a.title,
  a.seller_id,
  u.username        AS seller_username,
  a.started,
  a.ends,
  TIMESTAMPDIFF(SECOND, a.started, a.ends) AS duration_seconds,
  a.first_bid,
  a.current_price,
  a.buy_price,
  a.number_of_bids,
  COALESCE(b.bid_count, 0)          AS bid_count,
  COALESCE(b.unique_bidders, 0)     AS unique_bidders,
  b.last_bid_at,
  b.max_bid_amount,
  COALESCE(v.view_count, 0)         AS view_count,
  COALESCE(v.unique_viewers, 0)     AS unique_viewers,
  v.last_view_at
FROM auctions a
LEFT JOIN b ON b.auction_id = a.id
LEFT JOIN v ON v.auction_id = a.id
JOIN users u ON u.id = a.seller_id;

-- View: User activity summary
CREATE VIEW vw_user_activity AS
WITH
  bids_by_user AS (
    SELECT bidder_id AS user_id,
           COUNT(*)  AS bids_made,
           MAX(time) AS last_bid_at
    FROM bids
    GROUP BY bidder_id
  ),
  views_by_user AS (
    SELECT user_id,
           COUNT(*)      AS views_made,
           MAX(viewed_at) AS last_view_at
    FROM `views`
    GROUP BY user_id
  ),
  auctions_by_user AS (
    SELECT seller_id AS user_id,
           COUNT(*)  AS auctions_listed,
           SUM(ends < NOW()) AS auctions_ended
    FROM auctions
    GROUP BY seller_id
  )
SELECT
  u.id AS user_id,
  u.username,
  u.role,
  u.feedback_score,
  COALESCE(bu.bids_made, 0)       AS bids_made,
  bu.last_bid_at,
  COALESCE(vu.views_made, 0)      AS views_made,
  vu.last_view_at,
  COALESCE(au.auctions_listed, 0) AS auctions_listed,
  COALESCE(au.auctions_ended, 0)  AS auctions_ended
FROM users u
LEFT JOIN bids_by_user bu    ON bu.user_id = u.id
LEFT JOIN views_by_user vu   ON vu.user_id = u.id
LEFT JOIN auctions_by_user au ON au.user_id = u.id;

-- View: User-item interaction summary (uses UNION ALL)
CREATE VIEW vw_user_item_interactions AS
SELECT
  t.user_id,
  t.auction_id,
  SUM(t.views_count) AS views_count,
  SUM(t.bids_count)  AS bids_count,
  GREATEST(
    COALESCE(MAX(t.last_view_at), '1970-01-01 00:00:00'),
    COALESCE(MAX(t.last_bid_at),  '1970-01-01 00:00:00')
  ) AS last_interaction_at,
  MAX(t.max_bid_amount) AS max_bid_amount
FROM (
  -- Views side
  SELECT
    v.user_id,
    v.auction_id,
    COUNT(*)             AS views_count,
    0                    AS bids_count,
    MAX(v.viewed_at)     AS last_view_at,
    NULL                 AS last_bid_at,
    0.0                  AS max_bid_amount
  FROM `views` v
  GROUP BY v.user_id, v.auction_id

  UNION ALL

  -- Bids side
  SELECT
    b.bidder_id          AS user_id,
    b.auction_id,
    0                    AS views_count,
    COUNT(*)             AS bids_count,
    NULL                 AS last_view_at,
    MAX(b.time)          AS last_bid_at,
    MAX(b.amount)        AS max_bid_amount
  FROM bids b
  GROUP BY b.bidder_id, b.auction_id
) AS t
GROUP BY t.user_id, t.auction_id;

-- View: Training data for recommender (implicit rating from views and bids)
CREATE VIEW vw_reco_training AS
SELECT
  i.user_id,
  i.auction_id,
  LEAST(5.0, (0.2 * i.views_count) + (1.0 * i.bids_count)) AS implicit_rating,
  i.views_count,
  i.bids_count,
  i.last_interaction_at
FROM vw_user_item_interactions i;

-- =========================
-- Create and grant privileges to the app user (optional)
-- =========================
CREATE USER IF NOT EXISTS 'auction_user'@'localhost' IDENTIFIED BY 'auction123';
GRANT ALL PRIVILEGES ON auction_db.* TO 'auction_user'@'localhost';
FLUSH PRIVILEGES;
