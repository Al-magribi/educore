// Materi satu mata pelajaran (siswa): bab → materi (teks, video, lampiran),
// setara tab "Pembelajaran" di halaman mapel website. Video dan lampiran
// dibuka di aplikasi lain (YouTube/browser/penampil berkas).
import { Stack, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Linking, Pressable, StyleSheet, View } from "react-native";
import { useSelector } from "react-redux";

import { colors, spacing, touchTarget } from "../../theme/tokens";
import { AppText, Button, Card, EmptyState, ErrorState, Screen, Skeleton } from "../../ui";
import { ChevronDown, ChevronUp, CirclePlay, Paperclip } from "../../ui/icons";
import { resolveSchoolUrl as resolveUrl } from "../school/appInfo";
import { useGetSubjectDetailQuery } from "./api";
import { stripHtml } from "./lmsFormat";

const PREVIEW_LINES = 6;

function openLink(url) {
  if (url) Linking.openURL(url).catch(() => {});
}

function ContentBlock({ content, baseUrl }) {
  const [expanded, setExpanded] = useState(false);
  const text = stripHtml(content.body);
  const long = text.length > 280 || text.split("\n").length > PREVIEW_LINES;
  const videos = content.video_urls ?? [];
  const attachments = content.attachments ?? [];

  return (
    <View style={styles.content}>
      <AppText variant="label" style={styles.contentTitle}>
        {content.title}
      </AppText>
      {text ? (
        <>
          <AppText variant="body" numberOfLines={expanded || !long ? undefined : PREVIEW_LINES}>
            {text}
          </AppText>
          {long ? (
            <Button
              title={expanded ? "Tampilkan lebih sedikit" : "Baca selengkapnya"}
              variant="text"
              onPress={() => setExpanded((v) => !v)}
            />
          ) : null}
        </>
      ) : null}
      {videos.map((url, index) => (
        <Button
          key={`v-${url}`}
          title={videos.length > 1 ? `Putar video ${index + 1}` : "Putar video"}
          variant="secondary"
          icon={CirclePlay}
          onPress={() => openLink(url)}
          block
        />
      ))}
      {attachments.map((file, index) => (
        <Button
          key={`a-${file.url}`}
          title={file.name || `Lampiran ${index + 1}`}
          variant="secondary"
          icon={Paperclip}
          onPress={() => openLink(resolveUrl(baseUrl, file.url))}
          block
        />
      ))}
    </View>
  );
}

function ChapterCard({ chapter, index, open, onToggle, baseUrl }) {
  const contents = chapter.contents ?? [];
  return (
    <Card padded={false}>
      <Pressable
        onPress={onToggle}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`Bab ${index + 1}: ${chapter.title}, ${contents.length} materi`}
        style={styles.chapterHead}
      >
        <View style={styles.chapterText}>
          <AppText variant="caption" tone="muted">
            Bab {index + 1} · {contents.length} materi
          </AppText>
          <AppText variant="heading">{chapter.title}</AppText>
        </View>
        {open ? (
          <ChevronUp size={22} color={colors.muted} />
        ) : (
          <ChevronDown size={22} color={colors.muted} />
        )}
      </Pressable>
      {open ? (
        <View style={styles.chapterBody}>
          {chapter.description ? (
            <AppText variant="body" tone="muted">
              {stripHtml(chapter.description)}
            </AppText>
          ) : null}
          {contents.length === 0 ? (
            <AppText variant="body" tone="muted">
              Belum ada materi di bab ini.
            </AppText>
          ) : (
            contents.map((content) => (
              <ContentBlock key={content.id} content={content} baseUrl={baseUrl} />
            ))
          )}
        </View>
      ) : null}
    </Card>
  );
}

export default function SubjectDetailScreen() {
  const { id, name } = useLocalSearchParams();
  const baseUrl = useSelector((state) => state.school.baseUrl);
  const { data, error, isLoading, isFetching, refetch } = useGetSubjectDetailQuery(
    { subjectId: id },
    { skip: !id },
  );
  // Bab pertama terbuka; bab lain dibuka sendiri oleh siswa.
  const [openIds, setOpenIds] = useState(null);
  const chapters = data?.chapters ?? [];
  const opened = openIds ?? new Set(chapters.slice(0, 1).map((c) => c.id));
  const toggle = (chapterId) => {
    const next = new Set(opened);
    if (next.has(chapterId)) next.delete(chapterId);
    else next.add(chapterId);
    setOpenIds(next);
  };

  const title = data?.subject?.name ?? name ?? "Mata Pelajaran";

  let body;
  if (isLoading) {
    body = <Skeleton lines={6} />;
  } else if (error && !data) {
    body = <ErrorState error={error} onRetry={refetch} retrying={isFetching} />;
  } else if (chapters.length === 0) {
    body = (
      <EmptyState
        title="Belum ada materi"
        message="Guru belum menambahkan bab atau materi untuk mata pelajaran ini."
      />
    );
  } else {
    body = chapters.map((chapter, index) => (
      <ChapterCard
        key={chapter.id}
        chapter={chapter}
        index={index}
        open={opened.has(chapter.id)}
        onToggle={() => toggle(chapter.id)}
        baseUrl={baseUrl}
      />
    ));
  }

  return (
    <Screen edges={["left", "right"]} onRefresh={refetch} refreshing={isFetching && Boolean(data)}>
      <Stack.Screen options={{ title }} />
      {data?.subject?.teacher_name ? (
        <AppText variant="body" tone="muted">
          Guru: {data.subject.teacher_name}
        </AppText>
      ) : null}
      {body}
    </Screen>
  );
}

const styles = StyleSheet.create({
  chapterHead: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    minHeight: touchTarget + spacing.lg,
    padding: spacing.lg,
  },
  chapterText: { flex: 1, gap: 2 },
  chapterBody: {
    gap: spacing.lg,
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.lg,
  },
  content: {
    gap: spacing.sm,
    paddingTop: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  contentTitle: { color: colors.text, fontSize: 15 },
});
