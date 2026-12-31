-- The part of a suggester's screenshot players see, in pixels of the stored picture. It is always
-- 16:9, so its height follows from its width. Without one the whole picture is the photo.
alter table suggestion_pictures
    add column crop_x integer,
    add column crop_y integer,
    add column crop_width integer,
    add constraint suggestion_pictures_crop check (
        num_nulls(crop_x, crop_y, crop_width) = 3
        or (
            num_nulls(crop_x, crop_y, crop_width) = 0
            and crop_x >= 0
            and crop_y >= 0
            and crop_width > 0
            and crop_width % 16 = 0
            and crop_x + crop_width <= width
            and crop_y + crop_width / 16 * 9 <= height
        )
    );
