import React, { useState } from "react";
import { Image, Modal, Pressable, StyleSheet, Text, View } from "react-native";
import Screen from "../components/Screen";
import chapters from "../../assets/guide/chapters.json";

const images = {
  "connexion.png": require("../../assets/guide/connexion.png"),
  "chauffeur.png": require("../../assets/guide/chauffeur.png"),
  "parc.png": require("../../assets/guide/parc.png"),
  "station.png": require("../../assets/guide/station.png"),
  "ravitaillement.png": require("../../assets/guide/ravitaillement.png"),
};

export default function MobileUserGuide() {
  const [selected, setSelected] = useState(chapters[0].id);
  const [preview, setPreview] = useState(null);
  const chapter = chapters.find(item => item.id === selected);
  const image = images[chapter.screenshot];

  return (
    <Screen>
      <Text style={styles.intro}>Les captures utilisent des données de démonstration. Les écrans disponibles dépendent de ton rôle.</Text>
      <View style={styles.topics}>
        {chapters.map(item => (
          <Pressable key={item.id} accessibilityRole="button" accessibilityState={{ selected: item.id === selected }}
            onPress={() => setSelected(item.id)} style={[styles.topic, item.id === selected && styles.topicSelected]}>
            <Text style={[styles.topicText, item.id === selected && styles.topicTextSelected]}>{item.title}</Text>
          </Pressable>
        ))}
      </View>
      <View style={styles.chapter}>
        <Text accessibilityRole="header" style={styles.heading}>{chapter.title}</Text>
        {chapter.steps.map((step, index) => (
          <Text key={step} style={styles.step}>{index + 1}. {step}</Text>
        ))}
        {!!image && (
          <Pressable onPress={() => setPreview({ image, caption: chapter.caption })} accessibilityRole="button"
            accessibilityLabel={"Agrandir. " + chapter.caption}>
            <Image source={image} style={styles.screenshot} resizeMode="contain" accessible={false} />
            <Text style={styles.caption}>{chapter.caption} Toucher pour agrandir.</Text>
          </Pressable>
        )}
      </View>
      <Modal visible={!!preview} animationType="fade" onRequestClose={() => setPreview(null)}>
        <View style={styles.preview}>
          <Pressable onPress={() => setPreview(null)} accessibilityRole="button" style={styles.close}>
            <Text style={styles.topicTextSelected}>Fermer la capture</Text>
          </Pressable>
          {preview && <Image source={preview.image} style={styles.fullImage} resizeMode="contain" accessibilityLabel={preview.caption} />}
        </View>
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  intro: { color: "#475569" },
  topics: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  topic: { padding: 10, minHeight: 44, justifyContent: "center", backgroundColor: "#fff", borderRadius: 8, borderWidth: 1, borderColor: "#cbd5e1" },
  topicSelected: { backgroundColor: "#1d4ed8", borderColor: "#1d4ed8" },
  topicText: { color: "#1e3a8a", fontWeight: "600" },
  topicTextSelected: { color: "#fff", fontWeight: "700" },
  chapter: { padding: 14, backgroundColor: "#fff", borderRadius: 12, gap: 10 },
  heading: { fontSize: 17, fontWeight: "800", color: "#0f172a" },
  step: { color: "#1e293b", lineHeight: 21 },
  screenshot: { height: 420, width: "100%" },
  caption: { color: "#475569", paddingTop: 6 },
  preview: { flex: 1, backgroundColor: "#0f172a", padding: 16, paddingTop: 48 },
  close: { minHeight: 44, justifyContent: "center", alignItems: "center" },
  fullImage: { flex: 1, width: "100%" },
});
